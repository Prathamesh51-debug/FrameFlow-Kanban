import { mkdirSync } from "node:fs";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app";
import { openDatabase } from "./sqlite";
import { openPostgresDatabase } from "./postgres";
if (process.env.RENDER === "true" && !process.env.DATABASE_URL) {
  throw new Error("Render requires DATABASE_URL so tasks survive restarts.");
}
if (!process.env.DATABASE_URL) mkdirSync("data", { recursive: true });
const db = process.env.DATABASE_URL
  ? await openPostgresDatabase(
      process.env.DATABASE_URL,
      process.env.DATABASE_URL_UNPOOLED,
    )
  : openDatabase(process.env.DATABASE_PATH || "data/relay.sqlite");
const app = createApp(() => db, {
  demoFailures: process.env.DEMO_FAILURES !== "false",
});
app.get("*", serveStatic({ root: "./dist/client" }));
const portFlag = process.argv.indexOf("--port");
const server = serve(
  {
    fetch: app.fetch,
    hostname: process.env.HOST || "127.0.0.1",
    port: Number(
      portFlag >= 0 ? process.argv[portFlag + 1] : process.env.PORT || 3000,
    ),
  },
  (info) => console.log(`Relay API: http://127.0.0.1:${info.port}`),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    server.close();
    await db.close();
    process.exit(0);
  });
