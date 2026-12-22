import { writeFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
test("explore animated landing page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 930 });
  await page.goto("/");
  await expect(page.getByText("5,27,040")).toBeVisible({ timeout: 30000 });
  const canvas = page.locator(".pw-view canvas");
  await expect(page.getByLabel("Pause animation")).toBeVisible({
    timeout: 30000,
  });
  await page.getByLabel("Pause animation").click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/home.png", fullPage: true });
  const url = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  if (process.env.SAVE_FRAME === "1")
    writeFileSync(
      "public/production-cell.png",
      Buffer.from(url.split(",")[1], "base64"),
    );
  await canvas.press("ArrowLeft");
  await page.getByLabel("Play animation").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/phone.png" });
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByText("Investigate M001", { exact: true }).click();
  await expect(page).toHaveURL(/investigate\/M001/);
});
