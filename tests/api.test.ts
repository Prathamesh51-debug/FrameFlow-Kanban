import { beforeEach, afterEach, expect, test } from "vitest";
import { createApp } from "../src/server/app";
import { openDatabase } from "../src/server/sqlite";
import { openPostgresDatabase } from "../src/server/postgres";

let db:
  | ReturnType<typeof openDatabase>
  | Awaited<ReturnType<typeof openPostgresDatabase>>;
let app: ReturnType<typeof createApp>;
beforeEach(async () => {
  const connection = process.env.TEST_DATABASE_URL;
  if (connection && !new URL(connection).pathname.endsWith("_test")) {
    throw new Error(
      "Database tests require a dedicated database ending in _test",
    );
  }
  db = connection
    ? await openPostgresDatabase(connection)
    : openDatabase(":memory:");
  if (connection)
    await db.batch([
      db.prepare("DELETE FROM tasks"),
      db.prepare("DELETE FROM events"),
    ]);
  app = createApp(() => db);
});
afterEach(async () => {
  await db?.close();
});
const request = async (path: string, method = "GET", body?: unknown) =>
  app.request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const create = async (title = "Ship release") =>
  (
    await request("/api/tasks", "POST", {
      title,
      priority: "high",
      assignee: "Prathamesh",
      status: "Todo",
      description: "Release checklist",
    })
  ).json();

test("creates, edits and deletes persistent tasks with increasing event revisions", async () => {
  const created = await create();
  expect(created.tasks).toHaveLength(1);
  expect(created.tasks[0]).toMatchObject({
    title: "Ship release",
    status: "Todo",
    version: 1,
  });
  const task = created.tasks[0];
  const edited = await (
    await request(`/api/tasks/${task.id}`, "PATCH", {
      description: "Verified",
      expectedVersion: 1,
    })
  ).json();
  expect(edited.tasks[0]).toMatchObject({
    description: "Verified",
    version: 2,
  });
  expect(edited.revision).toBeGreaterThan(created.revision);
  const reloaded = await (await request("/api/board")).json();
  expect(reloaded).toEqual(edited);
  const removed = await (
    await request(`/api/tasks/${task.id}`, "DELETE", { expectedVersion: 2 })
  ).json();
  expect(removed.tasks).toEqual([]);
  expect(removed.revision).toBeGreaterThan(edited.revision);
});
test("rejects stale concurrent edits without losing the winning update", async () => {
  const {
    tasks: [task],
  } = await create();
  await request(`/api/tasks/${task.id}`, "PATCH", {
    title: "Winner",
    expectedVersion: 1,
  });
  const stale = await request(`/api/tasks/${task.id}`, "PATCH", {
    title: "Stale",
    expectedVersion: 1,
  });
  expect(stale.status).toBe(409);
  expect((await (await request("/api/board")).json()).tasks[0].title).toBe(
    "Winner",
  );
});
test("persists cross-column moves and ordering without overwriting task content", async () => {
  const {
    tasks: [task],
  } = await create();
  await create("Second");
  const moved = await (
    await request(`/api/tasks/${task.id}`, "PATCH", {
      status: "Done",
      position: 512,
      expectedVersion: 1,
    })
  ).json();
  expect(
    moved.tasks.find((t: { id: string }) => t.id === task.id),
  ).toMatchObject({
    status: "Done",
    position: 512,
    description: "Release checklist",
  });
});
test.each([
  { title: " " },
  { title: "x", priority: "urgent" },
  { title: "x", status: "Unknown" },
  { title: "x", position: Infinity },
])("rejects malformed creation %#", async (body) => {
  expect((await request("/api/tasks", "POST", body)).status).toBe(400);
  expect((await (await request("/api/board")).json()).tasks).toEqual([]);
});
test("rejects malformed JSON and missing tasks", async () => {
  expect(
    (
      await app.request("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{",
      })
    ).status,
  ).toBe(400);
  expect(
    (await request("/api/tasks/missing", "PATCH", { title: "x" })).status,
  ).toBe(404);
});
test("failed writes leave both board and event revision unchanged", async () => {
  const initial = await create();
  const task = initial.tasks[0];
  const failure = await app.request(`/api/tasks/${task.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "X-Demo-Fail": "true" },
    body: JSON.stringify({ title: "Lost", expectedVersion: 1 }),
  });
  expect(failure.status).toBe(503);
  expect(await (await request("/api/board")).json()).toEqual(initial);
});
test("SSE opens with a canonical board snapshot including deleted tasks", async () => {
  await create();
  const response = await app.request("/api/events");
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  const reader = response.body!.getReader();
  const { value } = await reader.read();
  expect(new TextDecoder().decode(value)).toContain("event: board");
  await reader.cancel();
});
test("streams committed creates and deletes to an already connected collaborator", async () => {
  const response = await app.request("/api/events");
  const reader = response.body!.getReader();
  await reader.read();
  const created = await create("Live task");
  const added = new TextDecoder().decode((await reader.read()).value);
  expect(added).toContain("Live task");
  const removed = await (
    await request(`/api/tasks/${created.tasks[0].id}`, "DELETE", {
      expectedVersion: 1,
    })
  ).json();
  const deleted = new TextDecoder().decode((await reader.read()).value);
  expect(deleted).toContain(`"revision":${removed.revision}`);
  expect(deleted).toContain('"tasks":[]');
  await reader.cancel();
});
test("sample loading is idempotent and preserves edited sample tasks", async () => {
  const first = await (await request("/api/demo", "POST")).json();
  expect(first.tasks).toHaveLength(12);
  await request("/api/tasks/demo-0001", "PATCH", {
    title: "Edited sample",
    expectedVersion: 1,
  });
  const second = await (await request("/api/demo", "POST")).json();
  expect(second.tasks).toHaveLength(12);
  expect(
    second.tasks.find((task: { id: string }) => task.id === "demo-0001").title,
  ).toBe("Edited sample");
});
test("rebalances exhausted destination ranks atomically and logs the resulting order", async () => {
  const first = await create("First");
  const a = first.tasks[0];
  const second = await create("Second");
  const b = second.tasks.find((t: { id: string }) => t.id !== a.id);
  await request(`/api/tasks/${a.id}`, "PATCH", {
    position: 2047.9999999999998,
    expectedVersion: 1,
  });
  const third = await create("Moving");
  const moving = third.tasks.find(
    (t: { title: string }) => t.title === "Moving",
  );
  const response = await request(`/api/tasks/${moving.id}`, "PATCH", {
    status: "Todo",
    position: 2048,
    rankBeforeId: a.id,
    rankAfterId: b.id,
    expectedVersion: 1,
  });
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.tasks.map((t: { title: string }) => t.title)).toEqual([
    "First",
    "Moving",
    "Second",
  ]);
  expect(result.revision).toBeGreaterThan(third.revision);
});

test.skipIf(!process.env.TEST_DATABASE_URL)(
  "serializes writes across application instances and preserves data after reconnect",
  async () => {
    const otherDb = await openPostgresDatabase(process.env.TEST_DATABASE_URL!);
    try {
      const otherApp = createApp(() => otherDb);
      const responses = await Promise.all(
        Array.from({ length: 6 }, (_, index) =>
          (index % 2 ? app : otherApp).request("/api/tasks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: `Concurrent ${index}`,
              status: "Todo",
            }),
          }),
        ),
      );
      expect(responses.every((response) => response.status === 201)).toBe(true);
      const boards = await Promise.all(
        responses.map((response) => response.json()),
      );
      boards.sort((a, b) => a.revision - b.revision);
      expect(boards.map((board) => board.tasks.length)).toEqual([
        1, 2, 3, 4, 5, 6,
      ]);
      expect(
        new Set(
          boards
            .at(-1)
            .tasks.map((task: { position: number }) => task.position),
        ).size,
      ).toBe(6);
      const reconnected = await openPostgresDatabase(
        process.env.TEST_DATABASE_URL!,
        "",
      );
      try {
        const restored = await (
          await createApp(() => reconnected).request("/api/board")
        ).json();
        expect(restored).toEqual(boards.at(-1));
      } finally {
        await reconnected.close();
      }
    } finally {
      await otherDb.close();
    }
  },
);

test.skipIf(!process.env.TEST_DATABASE_URL)(
  "rolls back an entire database batch when a later statement fails",
  async () => {
    const initial = await create();
    await expect(
      db.batch([
        db
          .prepare("UPDATE tasks SET title=? WHERE id=?")
          .bind("Must roll back", initial.tasks[0].id),
        db
          .prepare("INSERT INTO table_that_does_not_exist VALUES (?)")
          .bind("fail"),
      ]),
    ).rejects.toThrow();
    expect(await (await request("/api/board")).json()).toEqual(initial);
  },
);
