import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { STATUSES, type Snapshot } from "../shared/types";
import { EVENT_SQL, SNAPSHOT_SQL, type Database } from "./database";
import { demoTasks } from "../shared/demo";

const fields = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(10000),
  priority: z.enum(["low", "medium", "high"]),
  assignee: z.string().trim().max(80),
  status: z.enum(STATUSES),
  position: z.number().finite().min(-1e15).max(1e15),
});
const createSchema = fields
  .omit({ position: true })
  .extend({
    description: fields.shape.description.default(""),
    priority: fields.shape.priority.default("medium"),
    assignee: fields.shape.assignee.default(""),
    status: fields.shape.status.default("Backlog"),
  })
  .strict();
const patchSchema = fields
  .partial()
  .extend({
    expectedVersion: z.number().int().positive().optional(),
    rankBeforeId: z.string().max(100).nullable().optional(),
    rankAfterId: z.string().max(100).nullable().optional(),
  })
  .strict()
  .refine(
    (value) =>
      Object.keys(value).some(
        (key) =>
          !["expectedVersion", "rankBeforeId", "rankAfterId"].includes(key),
      ),
    "No changes supplied",
  )
  .refine(
    (value) =>
      (value.rankBeforeId === undefined && value.rankAfterId === undefined) ||
      (value.status !== undefined && value.position !== undefined),
    "Rank rebalance requires status and position",
  );
const decode = (row: Record<string, unknown>): Snapshot => ({
  revision: Number(row.revision),
  tasks: JSON.parse(String(row.payload)),
});
const snapshot = async (db: Database) =>
  decode((await db.prepare(SNAPSHOT_SQL).all()).results[0]);

export function createApp(
  getDatabase: (env: Record<string, unknown>) => Database,
  options = { demoFailures: true },
) {
  const app = new Hono<{ Bindings: Record<string, unknown> }>();
  app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Content-Type-Options", "nosniff");
    if (
      c.req.method !== "GET" &&
      c.req.header("Sec-Fetch-Site") === "cross-site"
    )
      return c.json({ error: "Cross-site writes are not allowed." }, 403);
    if (
      c.req.method !== "GET" &&
      Number(c.req.header("Content-Length") || 0) > 20000
    )
      return c.json({ error: "Request is too large." }, 413);
    if (
      c.req.method !== "GET" &&
      options.demoFailures &&
      c.req.header("X-Demo-Fail") === "true"
    )
      return c.json(
        { error: "Demo request failed. Your change was rolled back." },
        503,
      );
    await next();
  });
  app.onError((error, c) => {
    if (error instanceof SyntaxError)
      return c.json({ error: "Send valid JSON." }, 400);
    console.error("API request failed:", error.message);
    return c.json({ error: "Unable to save changes. Please try again." }, 500);
  });
  app.get("/api/health", (c) => c.json({ status: "ok" }));
  app.get("/api/board", async (c) =>
    c.json(await snapshot(getDatabase(c.env))),
  );
  app.post("/api/demo", async (c) => {
    const db = getDatabase(c.env);
    const now = new Date().toISOString();
    const output = await db.batch([
      db
        .prepare(
          `INSERT INTO tasks(id,title,description,priority,assignee,status,position,updatedAt) VALUES ${demoTasks.map(() => "(?,?,?,?,?,?,?,?)").join(",")} ON CONFLICT(id) DO NOTHING`,
        )
        .bind(
          ...demoTasks.flatMap((task, index) => [
            `demo-${String(index + 1).padStart(4, "0")}`,
            task.title,
            task.description,
            task.priority,
            task.assignee,
            task.status,
            ((index % 3) + 1) * 1024,
            now,
          ]),
        ),
      db.prepare(EVENT_SQL).bind("created"),
      db.prepare(SNAPSHOT_SQL),
    ]);
    return c.json(decode(output[2].results[0]));
  });
  app.post("/api/tasks", async (c) => {
    const result = createSchema.safeParse(await c.req.json());
    if (!result.success)
      return c.json({ error: result.error.issues[0].message }, 400);
    const db = getDatabase(c.env),
      data = result.data;
    const output = await db.batch([
      db
        .prepare(
          `INSERT INTO tasks(id,title,description,priority,assignee,status,position,updatedAt) VALUES(?,?,?,?,?,?,(SELECT COALESCE(MAX(position),0)+1024 FROM tasks WHERE status=?),?)`,
        )
        .bind(
          crypto.randomUUID(),
          data.title,
          data.description,
          data.priority,
          data.assignee,
          data.status,
          data.status,
          new Date().toISOString(),
        ),
      db.prepare(EVENT_SQL).bind("created"),
      db.prepare(SNAPSHOT_SQL),
    ]);
    return c.json(decode(output[2].results[0]), 201);
  });
  app.patch("/api/tasks/:id", async (c) => {
    const result = patchSchema.safeParse(await c.req.json());
    if (!result.success)
      return c.json({ error: result.error.issues[0].message }, 400);
    const { expectedVersion, rankBeforeId, rankAfterId, ...patch } =
      result.data;
    const keys = Object.keys(patch) as (keyof typeof patch)[];
    const db = getDatabase(c.env);
    const rebalance = rankBeforeId !== undefined || rankAfterId !== undefined;
    const versionWhere = expectedVersion === undefined ? "" : "AND version=?";
    const guard = [
      c.req.param("id"),
      ...(expectedVersion === undefined ? [] : [expectedVersion]),
    ];
    const normalization = rebalance
      ? [
          db
            .prepare(
              `WITH ranked AS (SELECT id, ROW_NUMBER() OVER (ORDER BY position,id)*1024 AS rank FROM tasks WHERE status=? AND id<>?) UPDATE tasks SET position=(SELECT rank FROM ranked WHERE ranked.id=tasks.id) WHERE id IN (SELECT id FROM ranked) AND EXISTS(SELECT 1 FROM tasks WHERE id=? ${versionWhere})`,
            )
            .bind(patch.status, c.req.param("id"), ...guard),
        ]
      : [];
    const assignments = keys.map((key) =>
      rebalance && key === "position"
        ? `position=(COALESCE((SELECT position FROM tasks WHERE id=? AND status=?),0)+COALESCE((SELECT position FROM tasks WHERE id=? AND status=?),(SELECT COALESCE(MAX(position),0)+2048 FROM tasks WHERE status=?)))/2`
        : `${key}=?`,
    );
    const values = keys.flatMap((key) =>
      rebalance && key === "position"
        ? [
            rankBeforeId ?? null,
            patch.status,
            rankAfterId ?? null,
            patch.status,
            patch.status,
          ]
        : [patch[key]],
    );
    const output = await db.batch([
      ...normalization,
      db
        .prepare(
          `UPDATE tasks SET ${assignments.join(",")}, updatedAt=?, version=version+1 WHERE id=? ${versionWhere}`,
        )
        .bind(...values, new Date().toISOString(), ...guard),
      db.prepare(EVENT_SQL).bind("updated"),
      db.prepare(SNAPSHOT_SQL),
    ]);
    const board = decode(output[output.length - 1].results[0]);
    if (!output[normalization.length].meta?.changes)
      return c.json(
        {
          error: board.tasks.some((task) => task.id === c.req.param("id"))
            ? "Someone changed this task. The latest version is now shown; review and try again."
            : "This task was deleted by another collaborator.",
          board,
        },
        board.tasks.some((task) => task.id === c.req.param("id")) ? 409 : 404,
      );
    return c.json(board);
  });
  app.delete("/api/tasks/:id", async (c) => {
    const raw = await c.req.text();
    const result = z
      .object({ expectedVersion: z.number().int().positive().optional() })
      .strict()
      .safeParse(raw ? JSON.parse(raw) : {});
    if (!result.success) return c.json({ error: "Invalid task version." }, 400);
    const db = getDatabase(c.env),
      version = result.data.expectedVersion;
    const output = await db.batch([
      db
        .prepare(
          `DELETE FROM tasks WHERE id=? ${version === undefined ? "" : "AND version=?"}`,
        )
        .bind(c.req.param("id"), ...(version === undefined ? [] : [version])),
      db.prepare(EVENT_SQL).bind("deleted"),
      db.prepare(SNAPSHOT_SQL),
    ]);
    const board = decode(output[2].results[0]);
    if (!output[0].meta?.changes)
      return c.json(
        {
          error:
            "This task changed or was already deleted. Review the latest board.",
          board,
        },
        board.tasks.some((task) => task.id === c.req.param("id")) ? 409 : 404,
      );
    return c.json(board);
  });
  app.get("/api/events", (c) => {
    const db = getDatabase(c.env);
    return streamSSE(c, async (stream) => {
      let closed = false;
      stream.onAbort(() => {
        closed = true;
      });
      const initial = await snapshot(db);
      let revision = initial.revision;
      await stream.writeSSE({
        event: "board",
        id: String(revision),
        data: JSON.stringify(initial),
      });
      let heartbeats = 0;
      while (!closed) {
        await stream.sleep(1200);
        if (closed) break;
        const events = await db
          .prepare(
            "SELECT revision,payload FROM events WHERE revision > ? ORDER BY revision LIMIT 100",
          )
          .bind(revision)
          .all();
        for (const event of events.results) {
          revision = Number(event.revision);
          await stream.writeSSE({
            event: "board",
            id: String(revision),
            data: JSON.stringify(decode(event)),
          });
        }
        if (++heartbeats % 12 === 0)
          await stream.writeSSE({ event: "heartbeat", data: "{}" });
      }
    });
  });
  app.notFound((c) => c.json({ error: "Not found." }, 404));
  return app;
}
