import { expect, test } from "@playwright/test";

for (const theme of ["light", "dark"]) {
  test(theme + " privacy evidence and mobile layout", async ({ page }) => {
    await page.addInitScript((t) => {
      localStorage.theme = t;
    }, theme);
    await page.setViewportSize({ width: 1366, height: 935 });
    const report = await (await page.request.get("/api/privacy")).json();
    await page.goto("/#/privacy");
    await expect(page.locator(".priv-matrix tbody tr")).toHaveCount(
      report.fields.length,
    );
    await expect(page.locator(".priv-check .priv-ok")).toHaveCount(5);
    await expect(page.locator(".priv-lead strong").first()).toHaveText(
      report.fields
        .reduce((n: number, r: { protected: number }) => n + r.protected, 0)
        .toLocaleString("en-US"),
    );
    await page.screenshot({ path: "../.runtime/privacy-" + theme + ".png" });
    await page.locator(".priv-examples summary").click();
    await expect(page.getByText("DEMO-PATIENT")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("aside")).toBeHidden();
    await page.locator(".priv-matrix").evaluate((el) => el.scrollIntoView());
    await page.screenshot({
      path: "../.runtime/privacy-phone-" + theme + ".png",
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  });
}
test("researchers do not request private evidence", async ({ page }) => {
  let requested = false;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/privacy")) requested = true;
  });
  await page.route("**/api/config", async (r) => {
    const config = await (await r.fetch()).json();
    await r.fulfill({ json: { ...config, operator: false } });
  });
  await page.goto("/#/privacy");
  await expect(page.getByText("Stable pseudonyms")).toBeVisible();
  await expect(page.locator(".priv-matrix")).toHaveCount(0);
  expect(requested).toBeFalsy();
});
test("pending and failed validation outcomes", async ({ page }) => {
  await page.route("**/api/privacy", async (r) => {
    const report = await (await r.fetch()).json();
    await r.fulfill({ json: { ...report, scan: null, links: false } });
  });
  await page.goto("/#/privacy");
  await expect(page.getByText("1 passed · 1 failed · 3 pending")).toBeVisible();
});
