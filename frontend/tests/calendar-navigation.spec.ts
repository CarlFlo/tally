import { expect, test, type Page } from "@playwright/test";
import { selectProfileByName } from "./navigation";

async function openCalendar(page: Page, view = "month", weekStart = 1) {
  await selectProfileByName(page, "My profile");
  await page.clock.install({ time: new Date("2026-01-15T10:00:00Z") });
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const boot = await response.json();
    Object.assign(boot.preferences, { timezone: "UTC", calendar_view: view, week_start: weekStart, theme: "system" });
    await route.fulfill({ response, json: boot });
  });
  await page.goto("/calendar");
}

function episode(day: string) {
  return {
    id: day, show_id: "fixture", show_name: "Release " + day, name: "Pilot",
    season: 1, number: 1, airdate: day, airstamp: day + "T12:00:00Z", watched: 0,
  };
}

test("the board fills the viewport and keeps desktop preferences separate from the drawer", async ({ page }) => {
  await page.route("**/api/calendar?*", route => route.fulfill({ json: [episode("2026-01-16")] }));
  await openCalendar(page);
  const rail = page.getByRole("button", { name: "On the horizon" });
  const compact = page.getByRole("button", { name: "Compact calendar" });
  const board = page.locator(".calendar-board");
  await expect(rail).toHaveAttribute("aria-expanded", "true");
  await expect(board.locator(".calendar-episode")).toHaveCount(1);
  const pinned = (await board.boundingBox())!;
  await rail.click();
  await expect.poll(async () => (await board.boundingBox())!.width).toBeGreaterThan(pinned.width + 240);
  const full = (await board.boundingBox())!;
  expect(full.width).toBeGreaterThan(1340);
  expect(full.y).toBeLessThan(150);
  expect(full.y + full.height).toBeGreaterThan(940);
  await page.screenshot({ path: "../docs/screenshots/calendar-full-width.png", animations: "disabled" });
  await compact.click();
  await page.reload();
  await expect(board).toHaveClass(/compact/);
  await expect(rail).toHaveAttribute("aria-expanded", "false");
  await page.setViewportSize({ width: 820, height: 900 });
  await rail.click();
  await expect(page.locator(".horizon-drawer")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(page.locator(".horizon-drawer")).toHaveCount(0);
  await expect(rail).toHaveAttribute("aria-expanded", "false");
  await rail.click();
  await expect(page.locator(".calendar-rail")).toBeVisible();
});

test("Next opens the prefetched month and the calendar filter also controls upcoming releases", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname, search } = new URL(request.url());
    if (pathname.startsWith("/api/shows") || pathname === "/api/calendar")
      requests.push(pathname + search);
  });
  await page.route("**/api/calendar?*", (route) => {
    const from = new URL(route.request().url()).searchParams.get("from");
    return route.fulfill({ json: [episode(from === "2025-12-29" ? "2026-01-16" : "2026-02-20")] });
  });
  await openCalendar(page);
  const next = "/api/calendar?from=2026-01-26&to=2026-03-02";
  await expect(page.locator(".day-cell")).toHaveCount(35);
  await expect(page.locator(".upcoming-card")).toContainText("2026-01-16");
  await expect.poll(() => requests).toContain(next);
  await page.getByRole("button", { name: "Next period" }).click();
  await expect(page.locator(".upcoming-card")).toContainText("2026-02-20");
  expect(requests.filter((path) => path === next)).toHaveLength(1);
  expect(requests).not.toContain("/api/shows");
  expect(requests).not.toContain("/api/shows/presence");

  const filter = page.locator(".calendar-filter-trigger");
  await filter.press("ArrowDown");
  await expect(page.getByRole("option", { name: "All episodes" })).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(filter).toBeFocused();
  await expect(filter).toHaveText("Watched");
  await expect(page.locator(".calendar-episode")).toHaveCount(0);
  await expect(page.locator(".calendar-rail")).toContainText("No episodes match this filter");
  await filter.click();
  await page.keyboard.press("Escape");
  await expect(filter).toBeFocused();
});

test("empty weeks check for follows without requesting library progress", async ({ page }) => {
  let libraryRequests = 0;
  await page.route("**/api/shows", (route) => {
    libraryRequests++;
    return route.fulfill({ json: [] });
  });
  await page.route("**/api/shows/presence", (route) => route.fulfill({ json: { has_shows: false } }));
  await page.route("**/api/calendar?*", (route) => route.fulfill({ json: [] }));
  const nextWeek = page.waitForRequest("**/api/calendar?from=2026-01-19&to=2026-01-26");
  await openCalendar(page, "week");
  await nextWeek;
  await expect(page.getByRole("button", { name: "Find a show" })).toBeVisible();
  expect(libraryRequests).toBe(0);
});

test("agenda excludes timezone padding and can recover from a filter with no matches", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route("**/api/calendar?*", (route) => route.fulfill({
    json: [episode("2026-01-14"), { ...episode("2026-01-17"), airstamp: "" }, episode("2026-02-14")],
  }));
  await openCalendar(page, "agenda");
  await expect(page.locator(".agenda-episode")).toHaveCount(1);
  await expect(page.locator(".agenda-episode")).toContainText("Time TBA");
  const upcoming = page.getByRole("button", { name: "On the horizon" });
  await expect(upcoming).toHaveAttribute("aria-expanded", "false");
  await upcoming.click();
  await expect(page.locator(".horizon-drawer")).toBeVisible();
  await expect(page.locator(".upcoming-card")).toHaveCount(1);
  await expect(page.locator(".release-countdown")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(upcoming).toBeFocused();
  await page.locator(".calendar-filter-trigger").click();
  await page.getByRole("option", { name: "Watched", exact: true }).click();
  const agenda = page.locator(".agenda");
  await expect(agenda).toContainText("No episodes match this filter");
  await agenda.getByRole("button", { name: "All episodes" }).click();
  await expect(page.locator(".agenda-episode")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("months include only the required whole weeks, including four and six row months", async ({ page }) => {
  const releases = ["Frost", "Light", "Dawn", "Moon", "Sun"].map(name => ({
    ...episode("2026-05-31"), id: name, show_id: name, show_name: name,
  }));
  await page.route("**/api/calendar?*", (route) => route.fulfill({ json: releases }));
  await openCalendar(page, "month", 0);
  const next = page.getByRole("button", { name: "Next period" });
  const cells = page.locator(".day-cell");
  await next.click();
  await expect(page.locator(".month-controls h1")).toHaveText("February 2026");
  await expect(cells).toHaveCount(28);
  await expect(page.locator(".day-cell.adjacent")).toHaveCount(0);
  await next.click();
  await expect(cells).toHaveCount(35);
  await next.click();
  await next.click();
  await expect(page.locator(".month-controls h1")).toHaveText("May 2026");
  await expect(cells).toHaveCount(42);
  const busy = cells.filter({ hasText: "Frost" });
  for (const [width, height] of [[1440, 900], [1024, 600], [375, 667], [320, 568], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await expect(cells.last()).toBeInViewport({ ratio: 1 });
    await expect(busy.getByText("Frost", { exact: true })).toBeVisible();
    if (width <= 600) {
      await busy.locator(".day-summary").click();
      await expect(page.locator(".day-releases .upcoming-card")).toHaveCount(5);
      await page.keyboard.press("Escape");
    }
    await expect.poll(() => page.evaluate(() => {
      const root = document.documentElement;
      return [root.scrollWidth <= root.clientWidth, root.scrollHeight];
    })).toEqual([true, height]);
  }
  await expect(page.locator(".day-cell:not(.adjacent)")).toHaveCount(31);
});

test("calendar distinguishes downloads, partial seasons and separate airings with accessible previews", async ({ page }) => {
  const pilot = {
    ...episode("2026-01-15"), show_name: "Winter Light", network: "Example TV",
    runtime: 47, downloaded: 1, favorite: 1, airstamp: "2026-01-15T09:00:00Z",
  };
  const season = { ...episode("2026-01-15"), season: 2, season_episode_count: 2, show_name: "Winter Light" };
  await page.route("**/api/calendar?*", (route) => route.fulfill({ json: [
    pilot, { ...season, id: "two", watched: 1 }, { ...season, id: "three", number: 2 },
    { ...episode("2026-01-16"), show_name: "The Harbour", watched: 1, downloaded: 1 },
  ] }));
  await openCalendar(page);
  const cards = page.locator(".today-cell .calendar-episode");
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toHaveClass(/aired/);
  await expect(cards.first().getByLabel("Downloaded")).toHaveCount(1);
  await expect(cards.first().getByLabel("Watched")).toHaveCount(0);
  await expect(cards.first().locator(".release-time")).toBeVisible();
  await expect(cards.last()).toContainText("1 of 2 watched");
  await expect(page.locator(".horizon-day").last()).toContainText("Tomorrow");
  await expect(page.locator(".calendar-episode.completed")).toHaveCount(1);
  const preview = page.getByRole("tooltip");
  await cards.first().hover();
  await expect(preview).toContainText("Pilot");
  await expect(preview).toContainText("Example TV");
  await expect(preview).toContainText("47 min");
  await page.screenshot({ path: "../docs/screenshots/calendar-preview.png", animations: "disabled" });
  await preview.hover();
  await expect(preview).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await page.mouse.move(0, 0);
  await page.locator(".calendar-filter-trigger").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Add show", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cards.first()).toBeFocused();
  await expect(preview).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await expect(cards.first()).toBeFocused();
  const collapse = page.getByRole("button", { name: "On the horizon" });
  await collapse.click();
  await expect(page.locator(".upcoming-card")).toHaveCount(0);
  await collapse.click();
  await expect(page.locator(".upcoming-card")).toHaveCount(3);
  await page.emulateMedia({ colorScheme: "light" });
  for (const width of [1280, 1100, 1024, 768, 375]) {
    await page.setViewportSize({ width, height: 812 });
    const toolbar = page.locator(".calendar-toolbar");
    expect(await toolbar.evaluate((item) => item.scrollWidth <= item.clientWidth + 1), String(width)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await expect(cards).toHaveCount(0);
  await expect(page.locator(".today-cell .day-summary span")).toHaveText(["Winter Light", "Winter Light"]);
  await page.locator(".today-cell .day-summary").click();
  await expect(page.locator(".day-releases .upcoming-card")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(page.locator(".today-cell .day-summary")).toBeFocused();
  await page.screenshot({ path: "../docs/screenshots/calendar-month-mobile.png", fullPage: true, animations: "disabled" });
});

test("the countdown shows seconds only in the last hour and catches up after a hidden tab", async ({ page }) => {
  await page.route("**/api/calendar?*", (route) => route.fulfill({ json: [episode("2026-01-15")] }));
  await openCalendar(page);
  const countdown = page.locator(".release-countdown");
  await expect(countdown).toHaveText(/^in \d+h \d+m$/);
  await page.clock.fastForward(65 * 60_000);
  await expect(countdown).toHaveText(/^in \d+m \d+s$/);
  const visibility = (hidden: boolean) => page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await visibility(true);
  const paused = await countdown.textContent();
  await page.clock.fastForward(60 * 60_000);
  await expect(countdown).toHaveText(paused!);
  await visibility(false);
  await expect(countdown).toHaveText("Available");
  await expect(page.locator(".calendar-episode")).toHaveClass(/aired/);
});
