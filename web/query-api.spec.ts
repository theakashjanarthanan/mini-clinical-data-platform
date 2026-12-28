import { test, expect } from "@playwright/test";

for (const theme of ["light", "dark"]) {
  test(theme + " query playground and fictional examples", async ({ page }) => {
    await page.addInitScript((t) => {
      localStorage.theme = t;
    }, theme);
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.goto("/#/guide");
    await page
      .getByRole("link", { name: "Open Query API playground", exact: false })
      .click();
    await expect(
      page.getByRole("link", { name: "Query API", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    const run = page.getByRole("button", { name: "Run request" });
    const editor = page.getByLabel("JSON request body");
    let calls = 0;
    page.on("request", (r) => {
      if (r.url().endsWith("/api/count")) calls++;
    });
    for (const preset of [
      "Challenge",
      "Diagnosis",
      "Drug",
      "Lab value",
      "High threshold",
      "Invalid unit",
    ]) {
      await page.getByRole("button", { name: preset, exact: true }).click();
      const sent = JSON.parse(await editor.inputValue());
      const pending = page.waitForResponse((r) =>
        r.url().endsWith("/api/count"),
      );
      await run.click();
      const response = await pending;
      expect(response.request().postDataJSON()).toEqual(sent);
      const body = await response.json();
      await expect(page.getByLabel("Response JSON")).toHaveText(
        JSON.stringify(body, null, 2),
      );
      if (preset === "Invalid unit")
        expect(body).toEqual({ error: "invalid_filters" });
      else if (preset === "High threshold")
        expect(body).toEqual({ status: "suppressed" });
      else expect(body.status).toBe("released");
      if (preset === "Challenge")
        await page.screenshot({ path: "../.runtime/query-" + theme + ".png" });
    }
    await editor.fill("{");
    await run.click();
    await expect(page.getByText("Invalid JSON", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Try 10" }).click();
    await expect(page.locator(".qp-demos pre")).toContainText('"count": 10');
    await page.getByRole("button", { name: "Try 9" }).click();
    await expect(page.locator(".qp-demos pre")).not.toContainText("count");
    expect(calls).toBe(6);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("aside")).toBeHidden();
    await page.getByRole("button", { name: "Challenge", exact: true }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: "../.runtime/query-mobile-" + theme + ".png",
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  });
}
test("untrusted count response is never shown", async ({ page }) => {
  await page.route("**/api/count", (r) =>
    r.fulfill({
      json: { status: "released", count: 3, extra: "untrusted-output" },
    }),
  );
  await page.goto("/#/query-api");
  await page.getByRole("button", { name: "Run request" }).click();
  await expect(page.getByText("Response unavailable")).toBeVisible();
  await expect(page.locator(".qp-result")).not.toContainText(
    "untrusted-output",
  );
  await expect(page.getByLabel("Response JSON")).toHaveCount(0);
});
