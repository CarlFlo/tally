import { test, expect } from "@playwright/test";
import { selectProfileByName } from "./navigation";

test("torrent tabs and page heading stay in place across loading and navigation", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.route("**/api/torrents/automation/runs?*", route => route.fulfill({ json: { runs: [] } }));
  const gate = Promise.withResolvers<void>();
  await page.route("**/api/settings/torrent-automation", async route => {
    await gate.promise;
    await route.continue();
  });
  await page.goto("/search");
  const nav = page.getByRole("navigation", { name: "Torrent search sections" });
  const heading = page.locator("#main h1");
  await expect(heading).toHaveText("Torrent search.");
  const original = await nav.elementHandle();
  const geometry = () => Promise.all([heading.boundingBox(), nav.boundingBox(),
    ...["Search", "Automation", "Previous Runs"].map(name =>
      nav.getByRole("link", { name, exact: true }).boundingBox())]);
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const form = page.locator(".torrent-search-form");
    await expect(form).toBeVisible();
    const initial = await geometry();
    const origin = (await form.boundingBox())!.y;
    await nav.getByRole("link", { name: "Automation" }).click();
    if (width === 1440) {
      try {
        await expect(page.locator(".torrent-loading")).toBeVisible();
        expect(await geometry()).toEqual(initial);
      } finally {
        gate.resolve();
      }
    }
    for (const [tab, content] of [
      ["Automation", ".torrent-automation-settings"],
      ["Previous Runs", ".torrent-page > .panel:not(.torrent-loading)"],
      ["Search", ".torrent-search-form"],
    ]) {
      const link = nav.getByRole("link", { name: tab, exact: true });
      if (tab !== "Automation") await link.click();
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(page.locator(content)).toBeVisible();
      expect(await original.evaluate(node => node.isConnected)).toBe(true);
      expect(await geometry()).toEqual(initial);
      expect((await page.locator(content).boundingBox())!.y).toBe(origin);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: "../docs/screenshots/search-" + tab.replace(" ", "-") + "-" + width + ".png" });
    }
  }
});

test("shared page headers align and scrollbars do not move content", async ({
  page,
}) => {
  await selectProfileByName(page, "My profile");
  for (const width of [2400, 1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    let left: number | undefined;
    for (const path of [
      "/calendar",
      "/shows",
      "/account",
      "/account/interface",
      "/account/security",
      "/admin/configuration/backups",
      "/admin/access/profiles",
      "/admin/operations/jobs",
      "/admin/operations/statistics",
      "/admin/operations/logs",
    ]) {
      await page.goto(path);
      const heading = page.locator("#main > .page > :is(.page-heading, .calendar-toolbar)");
      await expect(heading).toBeVisible();
      await expect(page.locator("#main .page")).toHaveCount(1);
      await expect(page.locator("#main h1")).toHaveCount(1);
      const before = (await heading.boundingBox())!;
      if (path.startsWith("/admin/")) {
        await expect(page.locator("#main h1")).toHaveText("Settings.");
        const nav = page.locator(".admin-navigation");
        await expect(nav.getByRole("group")).toHaveCount(4);
        await expect(nav.getByRole("link")).toHaveCount(11);
        await expect(nav.locator('a[aria-current="page"]')).toHaveAttribute("href", path);
        expect(await nav.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
      if (path.startsWith("/admin/operations/")) {
        const section = page.locator(".system-content .page-heading h2");
        await expect(section).toBeVisible();
        const content = (await page.locator(".system-content").boundingBox())!;
        expect(Math.abs((await section.boundingBox())!.x - content.x)).toBeLessThan(1);
        if (width >= 1280) {
          const nav = (await page.locator(".admin-navigation").boundingBox())!;
          expect(nav.x).toBe(before.x);
          expect(nav.x + nav.width).toBeLessThan(content.x);
        } else {
          expect(Math.abs(content.x - before.x)).toBeLessThan(1);
        }
      }
      if (left !== undefined) expect(Math.abs(before.x - left)).toBeLessThan(1);
      left = before.x;
      await page.evaluate(() => {
        document.body.style.minHeight = "3000px";
      });
      const after = (await heading.boundingBox())!;
      expect(after.x).toBe(before.x);
      expect(after.width).toBe(before.width);
      await page.evaluate(() => {
        document.body.style.minHeight = "";
      });
    }
  }
});

test("deployment settings keep one navigation and load only the active section", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const requests = new Set<string>();
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/settings")) requests.add(path);
  });
  await page.goto("/admin/access/profiles");
  const nav = page.getByRole("navigation", { name: "Deployment settings" });
  await expect(nav.locator('a[aria-current="page"]')).toHaveCount(1);
  const links = await nav.getByRole("link").allTextContents();
  await nav.getByRole("link", { name: "Backups", exact: true }).click();
  await expect(page.getByLabel("Automatic backups to keep")).toBeVisible();
  await expect(nav.getByRole("link")).toHaveText(links);
  expect([...requests]).toEqual(["/api/settings/backups"]);
  requests.clear();
  await nav.locator('a[href="/admin/configuration/integrations/search"]').click();
  await expect(page.getByLabel("Jackett base URL", { exact: true })).toBeVisible();
  expect([...requests]).toEqual(["/api/settings/search"]);
  const operations = nav.getByRole("group", { name: "Operations" });
  await operations.getByRole("link", { name: "Jobs", exact: true }).click();
  await expect(page.locator(".job-card")).toHaveCount(4);
  await expect(nav.getByRole("link")).toHaveText(links);
  await nav.getByRole("link", { name: "Schedules", exact: true }).click();
  await expect(page.locator(".schedule-editor")).toHaveCount(4);
  expect(requests.has("/api/settings/backups")).toBe(false);
});

test("header remains visible while scrolling", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.goto("/admin/operations/logs");
  const header = page.locator(".topbar");
  await expect(header).toBeVisible();
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px";
    window.scrollTo(0, 900);
  });
  expect((await header.boundingBox())!.y).toBe(0);
});
