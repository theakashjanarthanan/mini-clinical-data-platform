import { test, expect } from "@playwright/test";

for (const theme of ["light", "dark"]) {
  test(theme + " normalization evidence", async ({ page }) => {
    await page.addInitScript((value) => {
      localStorage.theme = value;
    }, theme);
    await page.setViewportSize({ width: 1440, height: 940 });
    const data = await (await page.request.get("/api/quality")).json();
    const fmt = (n: number) => n.toLocaleString("en-US");
    await page.goto("/#/quality");
    await expect(page.getByText("Patient integrity")).toBeVisible();
    await expect(page.locator(".q-counts b").first()).toHaveText(
      fmt(
        data.observations.links.checked +
          data.conditions.links.checked +
          data.medications.links.checked,
      ),
    );
    await expect(page.locator(".quality-units tbody tr")).toHaveCount(4);
    await page.locator(".q-examples summary").click();
    await expect(page.getByText("35 g/L", { exact: true })).toBeVisible();
    const ledger = page.locator(".q-ledger tbody tr");
    const required = ledger.filter({ hasText: "Timestamp to calendar date" });
    await expect(required.locator("td").last()).toHaveText(
      fmt(
        data.observations.rules["Timestamp to calendar date"] +
          data.medications.rules["Timestamp to calendar date"] +
          data.patients.rules["Timestamp to calendar date"] +
          data.conditions.rules["Timestamp to calendar date"],
      ),
    );
    expect(await ledger.locator("small:empty").count()).toBe(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: "../.runtime/quality-" + theme + ".png" });
    await page.locator(".q-ledger").evaluate((el) => el.scrollIntoView());
    await page.screenshot({ path: "../.runtime/rules-" + theme + ".png" });
    await page.getByLabel("Filter by source").selectOption("medications");
    await expect(required.locator("td").last()).toHaveText(
      fmt(data.medications.rules["Timestamp to calendar date"]),
    );
    const corrected = ledger.filter({ hasText: "Malformed stop cleared" });
    await expect(corrected.locator("td").last()).toHaveText(
      fmt(data.medications.rules["Malformed stop cleared"]),
    );
    await page.getByLabel("Filter rules").selectOption("zero");
    await expect(required).toHaveCount(0);
    expect(
      (await ledger.locator("td:last-child").allTextContents()).every(
        (x) => x === "0",
      ),
    ).toBeTruthy();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("aside")).toBeHidden();
    await page.getByLabel("Filter by source").selectOption("all");
    await page.getByLabel("Filter rules").selectOption("all");
    await page.locator(".q-ledger").evaluate((el) => el.scrollIntoView());
    await page.screenshot({
      path: "../.runtime/quality-mobile-" + theme + ".png",
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  });
}
