import { test, expect } from "@playwright/test";
test("collaborates across browsers, restores URL filters, rolls back failures, and persists moves", async ({
  browser,
  page,
  request,
}, testInfo) => {
  await request.post("/api/demo");
  const other = await browser.newContext();
  const collaborator = await other.newPage();
  await Promise.all([page.goto("/"), collaborator.goto("/")]);
  await expect(page.getByText("Live updates on")).toBeVisible();
  const title = `Release ${Date.now()}`;
  await page.getByRole("button", { name: "New task", exact: true }).click();
  await page.getByLabel("Task title", { exact: true }).fill(title);
  await page
    .getByLabel("Description", { exact: true })
    .fill("Verified in two independent sessions");
  await page.getByLabel("Assignee", { exact: true }).fill("Prathamesh");
  await page.getByLabel("Priority", { exact: true }).selectOption("high");
  await page.getByRole("button", { name: "Create task", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await expect(
    collaborator.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "Search tasks" }).fill(title);
  await page
    .getByLabel("Filter by priority", { exact: true })
    .selectOption("high");
  await page
    .getByLabel("Filter by assignee", { exact: true })
    .selectOption("Prathamesh");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Search tasks" })).toHaveValue(
    title,
  );
  await expect(page.getByText("Showing 1 of", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Board demo controls" }).click();
  await page
    .getByRole("button", { name: "Fail next change", exact: true })
    .click();
  await page.getByRole("heading", { name: title, exact: true }).click();
  await page.getByLabel("Task title", { exact: true }).fill(`${title} failed`);
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("rolled back");
  await page.getByRole("button", { name: "Close task details" }).click();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await page.getByRole("heading", { name: title, exact: true }).click();
  await page.getByLabel("Status", { exact: true }).selectOption("Done");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page
      .getByRole("region", { name: "Done column", exact: true })
      .getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await expect(
    collaborator
      .getByRole("region", { name: "Done column", exact: true })
      .getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Clear filters", exact: false })
    .click();
  await page.screenshot({
    path: testInfo.outputPath("desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: testInfo.outputPath("mobile.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("heading", { name: title, exact: true }).click();
  await page.getByRole("button", { name: "Delete task", exact: true }).click();
  await page.getByRole("button", { name: "Delete task", exact: true }).click();
  await expect(
    collaborator.getByRole("heading", { name: title, exact: true }),
  ).toHaveCount(0);
  await other.close();
});

test("preserves a local draft through a remote edit and lets the user resolve the conflict", async ({
  page,
  request,
}) => {
  const title = `Conflict ${Date.now()}`;
  const created = await (
    await request.post("/api/tasks", { data: { title, status: "Todo" } })
  ).json();
  const task = created.tasks.find(
    (value: { title: string }) => value.title === title,
  );
  await page.goto("/");
  await page.getByRole("heading", { name: title, exact: true }).click();
  await page
    .getByLabel("Description", { exact: true })
    .fill("My carefully written draft");
  await request.patch(`/api/tasks/${task.id}`, {
    data: { title: `${title} remote`, expectedVersion: 1 },
  });
  await expect(
    page.getByText("This task changed while you were editing.", {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Someone changed this task",
  );
  await expect(page.getByLabel("Description", { exact: true })).toHaveValue(
    "My carefully written draft",
  );
  await page
    .getByRole("button", { name: "Keep my draft and retry", exact: true })
    .click();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const saved = await (await request.get("/api/board")).json();
  expect(
    saved.tasks.find((value: { id: string }) => value.id === task.id),
  ).toMatchObject({ description: "My carefully written draft", version: 3 });
  await request.delete(`/api/tasks/${task.id}`, {
    data: { expectedVersion: 3 },
  });
});

test("persists pointer drag reordering and moving to another column", async ({
  page,
  request,
}) => {
  const suffix = Date.now();
  const titleA = `Drag A ${suffix}`,
    titleB = `Drag B ${suffix}`;
  await request.post("/api/tasks", {
    data: { title: titleA, status: "Backlog" },
  });
  await request.post("/api/tasks", {
    data: { title: titleB, status: "Backlog" },
  });
  await page.goto(`/?q=${encodeURIComponent(String(suffix))}`);
  const grip = page.getByRole("button", {
    name: `Drag ${titleB}`,
    exact: true,
  });
  const target = page.getByRole("button", {
    name: `Drag ${titleA}`,
    exact: true,
  });
  await grip.scrollIntoViewIfNeeded();
  const start = await grip.boundingBox(),
    end = await target.boundingBox();
  if (!start || !end) throw new Error("Drag targets must be visible");
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, {
    steps: 15,
  });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const board = await (await request.get("/api/board")).json();
      return board.tasks
        .filter((task: { title: string }) =>
          task.title.includes(String(suffix)),
        )
        .map((task: { title: string }) => task.title);
    })
    .toEqual([titleB, titleA]);
  const done = page.getByRole("region", { name: "Done column", exact: true });
  const source = await grip.boundingBox(),
    destination = await done.boundingBox();
  if (!source || !destination)
    throw new Error("Column targets must be visible");
  await page.mouse.move(
    source.x + source.width / 2,
    source.y + source.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    destination.x + destination.width / 2,
    destination.y + 110,
    { steps: 20 },
  );
  await page.mouse.up();
  await expect(
    done.getByRole("heading", { name: titleB, exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    done.getByRole("heading", { name: titleB, exact: true }),
  ).toBeVisible();
  const board = await (await request.get("/api/board")).json();
  for (const task of board.tasks.filter((value: { title: string }) =>
    value.title.includes(String(suffix)),
  ))
    await request.delete(`/api/tasks/${task.id}`, {
      data: { expectedVersion: task.version },
    });
});
