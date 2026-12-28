import { test, expect } from "@playwright/test";
test("query, clear, re-run, diagnostics and mobile layout", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/#/explorer");
  await expect(page.locator(".result strong")).toBeVisible();
  await page.screenshot({ path: "../.runtime/explorer.png", fullPage: true });
  await page.getByLabel("Threshold").fill("99999");
  await expect(page.locator(".result strong")).toHaveCount(0);
  await page.getByRole("button", { name: "Run query" }).click();
  await expect(page.getByText("Count withheld for privacy")).toBeVisible();
  await page.getByText("Clear all").click();
  await expect(page.getByRole("button", { name: "Run query" })).toBeDisabled();
  await page.getByText("Restore preset").click();
  await expect(page.locator(".result strong")).toBeVisible();
  await page.getByText("Data quality", { exact: true }).first().click();
  await expect(page.getByText("observations.csv")).toBeVisible();
  await page.getByText("Validation lab", { exact: true }).first().click();
  await page.getByText("Run checks").click();
  await expect(page.getByText("11 / 11 passed")).toBeVisible();
  await page.getByRole("link", { name: "Research explorer" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Toggle theme").click();
  await expect(page.locator("html")).not.toHaveClass(/tearing/);
  await page.screenshot({ path: "../.runtime/mobile.png", fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  expect(errors).toEqual([]);
});
for (const mode of ["light", "dark"]) {
  test(mode + " notifications and dismissal", async ({ page }) => {
    if (mode === "dark")
      await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/#/explorer");
    await expect(page.locator(".result strong")).toBeVisible();
    if (mode === "dark") await page.getByLabel("Toggle theme").click();
    const toast = page.locator("[data-sonner-toast]");
    const submit = page.getByRole("button", { name: "Run query" });
    const check = async (type: string, close = true) => {
      await expect(toast).toHaveAttribute("data-type", type);
      await page.mouse.move(1, 1);
      await page.waitForTimeout(500);
      const dismiss = toast.getByRole("button", {
        name: "Dismiss notification",
      });
      await expect(dismiss).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await toast.screenshot({
        path: "../.runtime/" + mode + "-" + type + ".png",
      });
      if (close) {
        await dismiss.hover();
        await expect(dismiss).not.toHaveCSS(
          "background-color",
          "rgba(0, 0, 0, 0)",
        );
        await dismiss.click();
        await expect(toast).toHaveCount(0, { timeout: 1500 });
      } else {
        await page.waitForTimeout(3500);
        await expect(toast).toBeVisible();
        await expect(toast).toHaveCount(0, { timeout: 2200 });
      }
    };
    await submit.click();
    await check("success", false);
    await page.getByLabel("Threshold").fill("99999");
    await submit.click();
    await check("warning");
    await page.getByText("Restore preset").click();
    await check("info");
    await page.route("**/api/count", (r) =>
      r.fulfill({ status: 503, body: "private details" }),
    );
    await submit.click();
    await check("error");
    await expect(page.getByText("private details")).toHaveCount(0);
  });
}

for (const theme of ["light", "dark"]) {
  test(theme + " loading states", async ({ page }) => {
    if (theme === "dark") {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript(() => {
        localStorage.theme = "dark";
      });
      await page.emulateMedia({ reducedMotion: "reduce" });
    }
    const hold = async (name: string) => {
      let release!: () => void;
      const wait = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(
        "**/api/" + name,
        async (route) => {
          await wait;
          await route.continue();
        },
        { times: 1 },
      );
      return release;
    };
    const config = await hold("config");
    const count = await hold("count");
    await page.goto("/#/explorer");
    const skeleton = page.locator('[data-slot="skeleton"]');
    const spinner = page.locator('[data-slot="spinner"]');
    await expect(spinner).toBeVisible();
    await expect(spinner).toHaveCSS(
      "animation-name",
      theme === "dark" ? "none" : "clarity-spin",
    );
    await page.screenshot({ path: "../.runtime/loading-" + theme + ".png" });
    config();
    await expect(
      page.locator(".result [data-slot=skeleton]").first(),
    ).toBeVisible();
    await expect(page.locator("button [data-slot=spinner]")).toBeVisible();
    await page
      .locator(".actions")
      .screenshot({ path: "../.runtime/counting-" + theme + ".png" });
    count();
    await expect(page.locator(".result strong")).toBeVisible();
    await expect(skeleton).toHaveCount(0);
    const quality = await hold("quality");
    await page.goto("/#/quality");
    await expect(
      page.locator(".metrics [data-slot=skeleton]").first(),
    ).toBeVisible();
    quality();
    await expect(page.getByText("observations.csv")).toBeVisible();
    const checks = await hold("checks");
    await page.goto("/#/lab");
    await page.getByText("Run checks").click();
    await expect(spinner).toBeVisible();
    await expect(skeleton.first()).toBeVisible();
    checks();
    await expect(page.getByText("11 / 11 passed")).toBeVisible();
    await expect(skeleton).toHaveCount(0);
    await expect(spinner).toHaveCount(0);
  });
}

for (const theme of ["light", "dark"]) {
  test(theme + " searchable clinical filters", async ({ page }) => {
    if (theme === "dark") {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript(() => {
        localStorage.theme = "dark";
      });
    }
    await page.goto("/#/explorer");
    await expect(page.locator(".result strong")).toBeVisible();
    const field = (name: string) =>
      page.getByRole("combobox", { name, exact: true });
    const condition = field("Condition"),
      drug = field("Generic drug"),
      lab = field("Lab test");
    await expect(condition).toHaveValue(/44054006/);
    await condition.click();
    await condition.pressSequentially("diabet");
    await expect(
      page.getByRole("option", { name: /Type 2 diabetes/ }),
    ).toBeVisible();
    await expect(page.getByRole("option").first()).toContainText(
      "Type 2 diabetes",
    );
    await page.screenshot({ path: "../.runtime/combobox-" + theme + ".png" });
    await condition.fill("zzzzzzz");
    await expect(page.getByText("No matches.", { exact: false })).toBeVisible();
    await condition.press("Escape");
    await expect(condition).toHaveValue(/44054006/);
    await expect(page.locator(".result strong")).toBeVisible();
    await condition.fill("15777000");
    await condition.press("Enter");
    await expect(condition).toHaveValue(/Prediabetes/);
    await expect(page.locator(".result strong")).toHaveCount(0);
    await drug.fill("LISIN");
    await page.getByRole("option", { name: "Lisinopril" }).click();
    await expect(drug).toHaveValue("Lisinopril");
    await lab.fill("10834");
    await lab.press("Enter");
    await expect(lab).toHaveValue(/10834-0/);
    await expect(page.getByText("Threshold (g/L)")).toBeVisible();
    await page.getByRole("button", { name: "Clear Generic drug" }).click();
    await expect(drug).toHaveValue("");
    await expect(page.getByLabel("Min. age")).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(condition).toHaveValue("");
    await expect(lab).toHaveValue("");
    await page.getByRole("button", { name: "Restore preset" }).click();
    await expect(lab).toHaveValue(/HbA1c/);
    await expect(drug).toHaveValue("Metformin");
    await expect(page.locator(".result strong")).toBeVisible();
  });
}

test("sidebar rail, synchronized transitions and contextual tooltips", async ({
  page,
}) => {
  await page.goto("/#/explorer");
  await expect(page.locator(".result strong")).toBeVisible();
  const sidebar = page.locator("#navigation");
  const minimize = page.getByRole("button", { name: "Minimize sidebar" });
  const expand = page.getByRole("button", { name: "Expand sidebar" });
  const tip = page.getByRole("tooltip").and(page.locator("[data-open]"));
  await expect(sidebar).toHaveCSS("width", "256px");
  await minimize.hover();
  await expect(tip).toContainText("Minimize sidebar");
  await minimize.click();
  await expect(sidebar).toHaveCSS("width", "48px");
  await expect(page.locator(".workspace")).toHaveCSS("margin-left", "48px");
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expand.hover();
  await expect(tip).toContainText("Expand sidebar");
  const quality = page.getByRole("link", { name: "Data quality" });
  await quality.hover();
  await expect(tip).toHaveText("Data quality");
  await expect(tip).toHaveCSS("opacity", "1");
  await page.screenshot({ path: "../.runtime/rail.png" });
  await quality.click();
  await expect(page.getByText("observations.csv")).toBeVisible();
  await expect(quality).toHaveAttribute("aria-current", "page");
  await page.getByLabel("Toggle theme").click();
  await page.keyboard.press("Shift+Tab");
  await expect(tip).toContainText("Expand sidebar");
  await expect(tip).toHaveCSS("opacity", "1");
  await page.screenshot({ path: "../.runtime/rail-dark.png" });
  await expand.click();
  await expect(sidebar).toHaveCSS("width", "256px");
  await expect(page.locator(".workspace")).toHaveCSS("margin-left", "256px");
});
test("mobile sidebar overlay and reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#/explorer");
  const open = page.getByRole("button", { name: "Open sidebar" });
  await open.click();
  await expect(page.locator("#navigation")).toHaveCSS(
    "transition-duration",
    "0s",
  );
  await expect(page.getByLabel("Close sidebar")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await open.click();
  await page.getByRole("link", { name: "Privacy center" }).click();
  await expect(page.locator("#navigation")).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Privacy center" }),
  ).toBeVisible();
});

test("accordion groups preserve independent choices across sidebar modes", async ({
  page,
}) => {
  await page.goto("/#/explorer");
  await expect(page.locator(".result strong")).toBeVisible();
  const button = (name: string) =>
    page.getByRole("button", { name: new RegExp("^" + name + "$", "i") });
  const groups = ["Workspace", "Operations", "Resources"];
  for (const name of groups) {
    await button(name).click();
    await expect(button(name)).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#nav-" + name.toLowerCase())).toHaveCSS(
      "height",
      "0px",
    );
  }
  await button("Workspace").press("Enter");
  await expect(
    page.getByRole("link", { name: "Research explorer" }),
  ).toBeVisible();
  await expect(button("Operations")).toHaveAttribute("aria-expanded", "false");
  await button("Minimize sidebar").click();
  await expect(page.locator("#navigation")).toHaveCSS("width", "48px");
  await expect(page.getByRole("link", { name: "Data quality" })).toBeVisible();
  await button("Expand sidebar").click();
  await expect(page.locator("#navigation")).toHaveCSS("width", "256px");
  await expect(page.locator("#nav-operations")).toHaveCSS("height", "0px");
  await page
    .locator("#navigation")
    .screenshot({ path: "../.runtime/accordion.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await button("Open sidebar").click();
  await button("Operations").press("Space");
  await expect(page.locator("#nav-operations")).toHaveCSS(
    "transition-duration",
    "0s",
  );
  await page.getByRole("link", { name: "Data quality" }).click();
  await expect(page.getByText("observations.csv")).toBeVisible();
});

test("sidebar and individual group choices survive reloads", async ({
  page,
}) => {
  await page.goto("/#/explorer");
  const btn = (name: string) =>
    page.getByRole("button", { name: new RegExp("^" + name + "$", "i") });
  await btn("Workspace").click();
  await btn("Resources").click();
  await page.reload();
  await expect(btn("Workspace")).toHaveAttribute("aria-expanded", "false");
  await expect(btn("Operations")).toHaveAttribute("aria-expanded", "true");
  await expect(btn("Resources")).toHaveAttribute("aria-expanded", "false");
  await btn("Minimize sidebar").click();
  await page.reload();
  await expect(btn("Expand sidebar")).toBeVisible();
  await expect(page.locator("#navigation")).toHaveCSS("width", "48px");
  await btn("Expand sidebar").click();
  await expect(btn("Resources")).toHaveAttribute("aria-expanded", "false");
  await btn("Operations").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await btn("Open sidebar").click();
  await page.reload();
  await expect(btn("Close sidebar")).toBeFocused();
  await expect(btn("Operations")).toHaveAttribute("aria-expanded", "false");
  await btn("Close sidebar").click();
  await page.reload();
  await expect(btn("Open sidebar")).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(btn("Minimize sidebar")).toBeVisible();
});
test("paper tear starts at the switch and works in both directions", async ({
  page,
}) => {
  await page.goto("/#/explorer");
  await expect(page.locator(".result strong")).toBeVisible();
  const toggle = page.getByLabel("Toggle theme");
  for (const dark of [true, false]) {
    if (!dark) await page.setViewportSize({ width: 390, height: 844 });
    await toggle.click();
    await page.waitForFunction(
      () =>
        document
          .getAnimations()
          .some(
            (a) =>
              a.effect instanceof KeyframeEffect &&
              a.effect.getTiming().duration === 980 &&
              a.effect.pseudoElement === "::view-transition-new(root)",
          ),
      null,
      { timeout: 3000 },
    );
    const snapshot = await page.evaluate(() => {
      const animations = document
        .getAnimations()
        .filter(
          (a) =>
            a.effect instanceof KeyframeEffect &&
            a.effect.getTiming().duration === 980 &&
            a.effect.pseudoElement?.startsWith("::view-transition-new"),
        );
      for (const a of animations) {
        a.pause();
        a.currentTime = 420;
      }
      const keyframe = animations
        .map((a) => a.effect as KeyframeEffect)
        .find((e) => e.pseudoElement === "::view-transition-new(root)")!
        .getKeyframes()[0];
      return {
        count: animations.length,
        origin: String(keyframe.clipPath).slice(0, 60),
      };
    });
    expect(snapshot.count).toBe(2);
    const rect = (await toggle.boundingBox())!;
    expect(snapshot.origin).toContain(
      rect.x + rect.width / 2 + "px " + (rect.y + rect.height / 2) + "px",
    );
    await page.waitForTimeout(100);
    await page.screenshot({
      path: "../.runtime/tear-" + (dark ? "dark" : "light") + ".png",
    });
    await page.evaluate(() =>
      document.getAnimations().forEach((a) => {
        if (a.playState === "paused") a.play();
      }),
    );
    await expect(page.locator("html")).not.toHaveClass(/tearing/);
    expect(
      await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) =>
                a.effect instanceof KeyframeEffect &&
                a.effect.pseudoElement?.startsWith("::view-transition"),
            ).length,
      ),
    ).toBe(0);
    expect(await page.evaluate(() => localStorage.theme)).toBe(
      dark ? "dark" : "light",
    );
  }
});
test("rapid theme changes and reduced motion", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#/explorer");
  const toggle = page.getByLabel("Toggle theme");
  await toggle.click();
  await page.waitForTimeout(150);
  await toggle.click();
  await expect(page.locator("html")).not.toHaveClass(/tearing/);
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await toggle.click();
  await expect(page.locator("html")).toHaveClass("dark");
  await page.reload();
  await expect(page.locator("html")).toHaveClass("dark");
  expect(errors).toEqual([]);
});

for (const mac of [false, true]) {
  test("sidebar shortcut " + (mac ? "Mac" : "Windows"), async ({ page }) => {
    await page.addInitScript((isMac) => {
      Object.defineProperty(navigator, "platform", {
        value: isMac ? "MacIntel" : "Win32",
      });
      localStorage.theme = isMac ? "dark" : "light";
    }, mac);
    await page.goto("/#/explorer");
    const shortcut = mac ? "Meta+b" : "Control+b";
    const minimize = page.getByLabel("Minimize sidebar");
    const expand = page.getByLabel("Expand sidebar");
    await minimize.hover();
    const tip = page.getByRole("tooltip").and(page.locator("[data-open]"));
    await expect(tip.getByText("+", { exact: true })).toBeVisible();
    await expect(tip.locator("kbd")).toHaveText([mac ? "CMD" : "Ctrl", "B"]);
    await expect(tip).toHaveCSS("opacity", "1");
    await tip.screenshot({
      path: "../.runtime/shortcut-" + (mac ? "mac" : "windows") + ".png",
    });
    await page.keyboard.press(mac ? "Control+b" : "Meta+b");
    await expect(minimize).toBeVisible();
    await page.keyboard.press(shortcut);
    await expect(expand).toBeVisible();
    await page.reload();
    await expect(expand).toBeVisible();
    await page.keyboard.press(shortcut);
    await expect(minimize).toBeVisible();
    await expect(page.getByLabel("Threshold")).toBeEnabled();
    await page.getByLabel("Threshold").focus();
    await expect(page.getByLabel("Threshold")).toBeFocused();
    await page.keyboard.press(shortcut);
    await expect(minimize).toBeVisible();
    await page.locator("h1").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByLabel("Open sidebar")).toBeVisible();
    await page.keyboard.press(shortcut);
    await expect(page.getByLabel("Close sidebar")).toBeFocused();
    await page.keyboard.press(shortcut);
    await expect(page.getByLabel("Open sidebar")).toBeFocused();
  });
}

test("dashboard live counts, source breakdown and navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/");
  await expect(page.locator(".cohort-number strong")).toBeVisible();
  await expect(page.locator(".source-table tbody tr")).toHaveCount(4);
  const report = await (await page.request.get("/api/quality")).json();
  for (const row of await page.locator(".source-table tbody tr").all()) {
    const source = (await row.locator("td").first().innerText())
      .trim()
      .split(".")[0];
    for (const label of ["Duplicates", "Rejected"]) {
      await expect(row.locator('[data-label="' + label + '"]')).toHaveText(
        report[source][label.toLowerCase()].toLocaleString("en-US"),
      );
    }
  }
  await page
    .locator(".source-table")
    .screenshot({
      path: "../.runtime/source-files.png",
      animations: "disabled",
    });
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#navigation")).toHaveCSS("width", "256px");
  await page.screenshot({
    path: "../.runtime/dashboard-light.png",
    animations: "disabled",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Input", exact: true }).click();
  await expect(page.locator(".donut b")).toHaveText(
    await page.locator(".statistic b").first().innerText(),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByLabel("Toggle theme").click();
  await page.screenshot({
    path: "../.runtime/dashboard-dark.png",
    fullPage: true,
  });
  for (const width of [1024, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    if (width === 390)
      await page.screenshot({
        path: "../.runtime/dashboard-phone.png",
        fullPage: true,
      });
  }
  await page.getByRole("link", { name: "Open research explorer" }).click();
  await expect(page.locator(".result strong")).toBeVisible();
});
test("researcher dashboard respects suppression and excludes diagnostics", async ({
  page,
}) => {
  let diagnostic = false;
  page.on("request", (r) => {
    if (r.url().includes("/api/quality")) diagnostic = true;
  });
  await page.route("**/api/config", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      json: { ...(await response.json()), operator: false },
    });
  });
  await page.route("**/api/count", (r) =>
    r.fulfill({ json: { status: "suppressed" } }),
  );
  await page.goto("/");
  await expect(page.getByText("Count withheld for privacy")).toBeVisible();
  await expect(page.getByText("Filter catalog")).toBeVisible();
  await expect(
    page.locator(".stat-grid,.source-table,.cohort-number strong"),
  ).toHaveCount(0);
  expect(diagnostic).toBe(false);
});
