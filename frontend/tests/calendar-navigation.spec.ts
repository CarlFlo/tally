import { expect, test, type Page } from "@playwright/test";
import { selectProfileByName } from "./navigation";

async function openCalendar(page: Page, view = "month") {
  await selectProfileByName(page, "My profile");
  await page.clock.install({ time: new Date("2026-01-15T10:00:00Z") });
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const boot = await response.json();
    Object.assign(boot.preferences, { timezone: "UTC", calendar_view: view, week_start: 1 });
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
  const next = "/api/calendar?from=2026-01-26&to=2026-03-09";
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
  await expect(page.locator(".upcoming-card")).toHaveCount(1);
  await expect(page.locator(".release-countdown")).toHaveCount(0);
  await page.locator(".calendar-filter-trigger").click();
  await page.getByRole("option", { name: "Watched", exact: true }).click();
  const agenda = page.locator(".agenda");
  await expect(agenda).toContainText("No episodes match this filter");
  await agenda.getByRole("button", { name: "All episodes" }).click();
  await expect(page.locator(".agenda-episode")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
