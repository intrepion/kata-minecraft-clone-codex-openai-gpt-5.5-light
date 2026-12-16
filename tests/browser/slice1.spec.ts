import { expect, test } from "@playwright/test";
import { collectPageErrors } from "./helpers";

test("Slice 1 boots a rendered Starter Valley with movement and target face", async ({ page }) => {
  const errors = collectPageErrors(page);

  await page.goto("/app.html");
  await expect(page.locator("canvas")).toBeVisible();
  await expect.poll(async () => page.evaluate(() => window.__blockstead?.snapshot().renderedVertices ?? 0)).toBeGreaterThan(1000);

  await expect.poll(() => page.evaluate(() => Boolean(window.__blockstead?.snapshot().target?.face))).toBe(true);
  const before = await page.evaluate(() => window.__blockstead?.snapshot().player);
  await page.keyboard.down("KeyW");
  try {
    await expect.poll(() => page.evaluate(() => window.__blockstead?.snapshot().player.z)).toBeLessThan(before!.z - 0.1);
  } finally {
    await page.keyboard.up("KeyW");
  }
  await expect(page.locator("#hotbar")).toContainText("dirt");

  const screenshot = await page.screenshot();
  expect(screenshot.length).toBeGreaterThan(10_000);
  expect(errors).toEqual([]);
});
