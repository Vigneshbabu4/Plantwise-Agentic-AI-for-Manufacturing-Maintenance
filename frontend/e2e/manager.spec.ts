import { test, expect } from "@playwright/test";
test("Telugu risk conversation and simplified navigation", async ({ page }) => {
  await page.goto("/chat");
  await page.getByLabel("Conversation language").selectOption("te-IN");
  await page.getByText("ఏ యంత్రాలకు అత్యధిక ప్రమాదం ఉంది?").click();
  await expect(page.locator(".reply").first()).toContainText("అధిక ప్రమాద", {
    timeout: 20000,
  });
  await expect(page.locator(".reply a")).toHaveCount(7);
  await page.getByLabel("Question").fill("M001 ప్రమాద స్థాయి ఎంత?");
  await page.getByText("Send", { exact: true }).click();
  await expect(page.locator(".reply")).toHaveCount(2);
  await page.screenshot({ path: "test-results/chat.png" });
  await page.locator(".reply a").first().click();
  await expect(
    page.getByRole("heading", { name: "Machine profile" }),
  ).toBeVisible();
  await expect(page.locator("nav")).not.toContainText("Monthly Data");
  await expect(page.locator("nav")).not.toContainText("Machine Monitoring");
  await page.goto("/updates");
  await expect(page).toHaveURL(/dashboard$/);
  await page.goto("/machines");
  await expect(page).toHaveURL(/plants$/);
});
