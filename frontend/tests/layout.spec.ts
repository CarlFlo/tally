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
  await expect(page.locator(".torrent-page .page-heading p")).toHaveCount(0);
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
      "/account/preferences",
      "/account/interface",
      "/account/security",
      "/account/notifications",
      "/account/danger-zone",
      "/settings/integrations/torrent-client",
      "/settings/integrations/torrent-search",
      "/settings/integrations/artwork",
      "/settings/integrations/notifications",
      "/settings/administration/debug",
      "/settings/administration/about",
      "/settings/maintenance/backups",
      "/settings/administration/profiles",
      "/settings/operations/jobs",
      "/settings/operations/statistics",
      "/settings/operations/logs",
    ]) {
      await page.goto(path);
      const heading = page.locator("#main > .page > :is(.page-heading, .calendar-toolbar)");
      await expect(heading).toBeVisible();
      await expect(page.locator("#main .page")).toHaveCount(1);
      await expect(page.locator("#main h1")).toHaveCount(1);
      const before = (await heading.boundingBox())!;
      const admin = path.startsWith("/settings/");
      if (admin || path.startsWith("/account/")) {
        await expect(page.locator("#main h1")).toHaveText(admin ? "Settings." : "My profile.");
        const section = page.locator(".settings-content > h2");
        await expect(section).toBeVisible();
        const content = (await page.locator(".settings-content").boundingBox())!;
        expect(Math.abs((await section.boundingBox())!.x - content.x)).toBeLessThan(1);
        const nav = page.locator(".settings-tabs");
        const trigger = page.getByRole("button", { name: "Open navigation" });
        if (width === 390) {
          expect(Math.abs(content.x - before.x)).toBeLessThan(1);
          await expect(nav).toHaveCount(0);
          await trigger.click();
          expect((await page.getByRole("dialog").boundingBox())!.x).toBe(0);
        } else {
          await expect(trigger).toHaveCount(0);
          const box = (await nav.boundingBox())!;
          expect(box.x).toBe(before.x);
          expect(box.x + box.width).toBeLessThan(content.x);
        }
        await expect(nav.getByRole("group")).toHaveCount(admin ? 4 : 0);
        await expect(nav.getByRole("link")).toHaveCount(admin ? 11 : 5);
        const current = nav.locator('a[aria-current="page"]');
        await expect(current).toHaveAttribute("href", path);
        await expect(section).toHaveText(await current.innerText());
        expect(await nav.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
        if (width === 390) {
          await page.keyboard.press("Escape");
          await expect(trigger).toBeFocused();
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(width);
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
  await page.goto("/settings/administration/profiles");
  const nav = page.getByRole("navigation", { name: "Deployment settings" });
  await expect(nav.locator('a[aria-current="page"]')).toHaveCount(1);
  const links = await nav.getByRole("link").allTextContents();
  await nav.getByRole("link", { name: "Backups", exact: true }).click();
  await expect(page.getByLabel("Automatic backups to keep")).toBeVisible();
  await expect(nav.getByRole("link")).toHaveText(links);
  expect([...requests]).toEqual(["/api/settings/backups"]);
  requests.clear();
  await nav.locator('a[href="/settings/integrations/torrent-search"]').click();
  await expect(page.getByLabel("Jackett base URL", { exact: true })).toBeVisible();
  expect([...requests]).toEqual(["/api/settings/search"]);
  requests.clear();
  const operations = nav.getByRole("group", { name: "Operations" });
  await operations.getByRole("link", { name: "Jobs", exact: true }).click();
  await expect(page.locator(".job-card")).toHaveCount(4);
  await expect(nav.getByRole("link")).toHaveText(links);
  await expect(nav.getByRole("link", { name: "Schedules", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Run history" })).toBeVisible();
  for (const card of await page.locator(".job-card").all()) {
    await card.getByRole("button", { name: "Edit schedule" }).click();
    await expect(card.getByLabel("Cron expression")).toBeVisible();
    await expect(card.locator(".schedule-preview li")).toHaveCount(3);
    await expect(card.getByRole("button", { name: "Run now" })).toBeVisible();
  }
  expect([...requests]).toEqual([]);
  await page.goto("/settings/maintenance/schedules");
  await expect(page).toHaveURL("/settings/operations/jobs");
  await expect(nav.locator('a[aria-current="page"]')).toHaveText("Jobs");
});

test("Jobs previews preset changes without saving and protects a single schedule draft", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.goto("/settings/scheduling");
  await expect(page).toHaveURL("/settings/operations/jobs");
  const card = page.getByRole("region", { name: "Automatic backup" });
  await card.getByRole("button", { name: "Edit schedule" }).click();
  const cron = card.getByLabel("Cron expression");
  const saved = await cron.inputValue();
  const preset = card.getByRole("combobox");
  const days = "1st, 15th and 29th at 03:00";
  await expect(preset.getByRole("option", { name: days })).toHaveAttribute("value", "0 3 */14 * *");
  const change = saved === "0 3 */14 * *" ? "Every Sunday at 03:00" : days;
  await preset.selectOption({ label: change });
  await expect(card.locator(".schedule-preview-description")).toHaveText(change);
  await expect(cron).not.toHaveValue(saved);
  await expect(card.getByRole("button", { name: "Run now" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(1);
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("link", { name: "Backups", exact: true }).click();
  await expect(page).toHaveURL("/settings/operations/jobs");
  await expect(card.locator(".schedule-preview-description")).toHaveText(change);
  await page.getByRole("button", { name: "Revert changes" }).click();
  await expect(cron).toHaveValue(saved);
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
});

test("settings drawer follows navigation, respects drafts and closes on resize", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.setViewportSize({ width: 375, height: 680 });
  await page.goto("/admin/configuration/integrations/artwork");
  await expect(page).toHaveURL("/settings/integrations/artwork");
  const trigger = page.getByRole("button", { name: "Open navigation" });
  const drawer = page.getByRole("dialog", { name: "Settings" });
  const token = page.getByLabel("TMDB API read access token", { exact: true });
  await token.fill("draft");
  await trigger.click();
  await drawer.getByRole("button", { name: "Close dialog" }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  const jobs = drawer.getByRole("link", { name: "Jobs", exact: true });
  page.once("dialog", prompt => prompt.dismiss());
  await jobs.click();
  await expect(drawer).toBeVisible();
  const bounds = (await drawer.boundingBox())!;
  await page.mouse.click(bounds.x + bounds.width + 10, 120);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(token).toHaveValue("draft");
  await trigger.click();
  page.once("dialog", prompt => prompt.accept());
  await jobs.click();
  await expect(page).toHaveURL("/settings/operations/jobs");
  await expect(drawer).toHaveCount(0);
  await trigger.click();
  await expect(drawer.getByRole("link", { name: "Debug" })).toBeVisible();
  await page.setViewportSize({ width: 1100, height: 740 });
  await expect(drawer).toHaveCount(0);
  await expect(page.locator(".settings-tabs")).toBeVisible();
  await page.setViewportSize({ width: 768, height: 740 });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".settings-tabs")).toHaveCount(0);
  await page.goBack();
  await expect(token).toHaveValue("");
});

test("the legacy jobs URL opens a localized panel with room for each schedule label", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.route("**/api/bootstrap", async route => {
    const response = await route.fetch();
    const boot = await response.json();
    boot.profile.locale = "uk";
    await route.fulfill({ response, json: boot });
  });
  await page.goto("/admin/operations/jobs");
  await expect(page).toHaveURL("/settings/operations/jobs");
  await expect(page.locator("html")).toHaveAttribute("lang", "uk");
  await expect(page.locator(".settings-content > h2")).toHaveText("Завдання");
  await expect(page.getByRole("button", { name: "Змінити розклад" })).toHaveCount(4);
  await expect(page.locator(".job-purpose").first()).toContainText("Оновлює дані");
  const switches = page.locator(".job-schedule-toggle");
  await expect(switches).toHaveCount(4);
  for (const control of await switches.all()) {
    expect(await control.evaluate(el => {
      const knob = getComputedStyle(el, "::before");
      const start = el.getBoundingClientRect().left + el.clientLeft + parseFloat(knob.left);
      const label = el.querySelector("span")!;
      const box = label.getBoundingClientRect();
      return label.scrollWidth <= label.clientWidth &&
        (box.right <= start || box.left >= start + parseFloat(knob.width));
    })).toBe(true);
  }
});

test("header remains visible while scrolling", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.goto("/settings/operations/logs");
  const header = page.locator(".topbar");
  await expect(header).toBeVisible();
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px";
    window.scrollTo(0, 900);
  });
  expect((await header.boundingBox())!.y).toBe(0);
});
