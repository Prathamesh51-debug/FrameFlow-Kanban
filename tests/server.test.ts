import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

test("refuses to start on Render without persistent database configuration", () => {
  const env: NodeJS.ProcessEnv = { ...process.env, RENDER: "true" };
  delete env.DATABASE_URL;
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "src/server/node.ts", "--port", "0"],
    {
      env,
      encoding: "utf8",
      timeout: 2000,
    },
  );
  expect(result.stderr).toContain("Render requires DATABASE_URL");
  expect(result.status).not.toBe(0);
});
