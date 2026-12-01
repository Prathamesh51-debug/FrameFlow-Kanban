import { test, expect } from "@playwright/test";

test("presents the selected Premiere workspace and supports a mobile task drawer", async ({
  page,
  request,
}) => {
  await request.post("/api/demo");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Stories in motion.", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Hoichoi workspace", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Live updates on", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "New task", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await page.getByLabel("Task title", { exact: true }).fill("A mobile draft");
  await page
    .getByLabel("Description", { exact: true })
    .fill("Keyboard and focus remain usable in the dark drawer.");
  await page.keyboard.press("Tab");
  expect(
    await drawer.evaluate((element) =>
      element.contains(document.activeElement),
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "New task", exact: true }),
  ).toBeFocused();
});
