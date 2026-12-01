import { test, expect } from "@playwright/test";

test("adds a custom assignee through the filter and shares the saved name across sessions", async ({
  page,
  browser,
  request,
}) => {
  await request.post("/api/demo");
  await page.goto("/");
  await page
    .getByRole("textbox", { name: "Search tasks" })
    .fill("No matching task yet");
  await page
    .getByLabel("Filter by priority", { exact: true })
    .selectOption("low");
  const filter = page.getByLabel("Filter by assignee", { exact: true });
  await expect(
    filter.getByRole("option", { name: "Add assignee…", exact: true }),
  ).toHaveCount(1);
  await filter.selectOption({ label: "Add assignee…" });
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  const assignee = `Riya ${Date.now()}`;
  const title = `A task for ${assignee}`;
  await expect(page.getByLabel("Assignee", { exact: true })).toBeFocused();
  await page.getByLabel("Assignee", { exact: true }).fill(assignee);
  await page.getByLabel("Task title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Create task", exact: true }).click();
  await expect(drawer).toHaveCount(0);
  await expect(
    filter.getByRole("option", { name: assignee, exact: true }),
  ).toHaveCount(1);
  await expect(filter).toHaveValue(assignee);
  await expect(page.getByRole("textbox", { name: "Search tasks" })).toHaveValue(
    "",
  );
  await expect(
    page.getByLabel("Filter by priority", { exact: true }),
  ).toHaveValue("");
  await page.reload();
  await expect(filter).toHaveValue(assignee);
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  const other = await browser.newContext();
  try {
    const collaborator = await other.newPage();
    await collaborator.goto("/");
    await expect(
      collaborator
        .getByLabel("Filter by assignee", { exact: true })
        .getByRole("option", { name: assignee, exact: true }),
    ).toHaveCount(1);
    await collaborator
      .getByRole("button", { name: "New task", exact: true })
      .click();
    expect(
      await collaborator
        .locator("#team-members option")
        .evaluateAll(
          (options, name) =>
            options.some(
              (option) => (option as HTMLOptionElement).value === name,
            ),
          assignee,
        ),
    ).toBe(true);
  } finally {
    await other.close();
    const board = await (await request.get("/api/board")).json();
    const task = board.tasks.find(
      (value: { title: string }) => value.title === title,
    );
    if (task)
      await request.delete(`/api/tasks/${task.id}`, {
        data: { expectedVersion: task.version },
      });
  }
});
