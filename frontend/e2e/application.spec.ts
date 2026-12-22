import { test, expect } from "@playwright/test";
test("historical workflow", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => {
    console.log(e.message);
    errors.push(e.message);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await page.goto("/");
  await page.getByRole("link",{name:"Open dashboard"}).click();
  await expect(page.getByText("418 h")).toBeVisible({ timeout: 35000 });
  await page.screenshot({ path: "test-results/dashboard.png" });
  await page.getByLabel("Plant", { exact: true }).selectOption("PA");
  await expect(page.getByText("10", { exact: true }).first()).toBeVisible();
  await page.getByPlaceholder("Search machines…").fill("M001");
  await page.locator(".global a").first().click();
  await page.getByText("Sensor Analytics").click();
  await page.getByLabel("Date range").selectOption("1");
  await expect(page.getByText("Valid means & flagged samples")).toBeVisible();
  await page.getByText("Spare Parts", { exact: true }).click();
  await expect(
    page.getByText("Motor Bearing", { exact: true }).first(),
  ).toBeVisible();
  await page.locator(".tabs a").click();
  await page
    .getByPlaceholder("Ask about equipment, parts or downtime…")
    .fill("Why is vibration rising?");
  await page.getByRole("button", { name: "Investigate", exact: true }).click();
  await expect(page.getByText("Supporting evidence")).toBeVisible({
    timeout: 30000,
  });
  const dl = page.waitForEvent("download");
  await page.getByText("PDF", { exact: true }).click();
  expect((await dl).suggestedFilename()).toContain(".pdf");
  await page.getByText("Request or review approval").click();
  await page.locator("details").first().locator("summary").click();
  await page.getByPlaceholder("Reviewer name").first().fill("Workflow test");
  await page.getByPlaceholder("Reason").first().fill("Request review");
  await page.getByText("Record decision").first().click();
  await expect(
    page.locator("details").first().getByText("Pending"),
  ).toBeVisible();
  for (const a of await page.locator("nav div a").all()) {
    await a.click();
    await page.waitForTimeout(300);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Menu", { exact: true }).click();
  await page.getByText("Dashboard", { exact: true }).first().click();
  await expect(page.getByText("Machine health")).toBeVisible();
  await page.screenshot({ path: "test-results/mobile.png" });
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});
