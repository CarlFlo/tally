import { expect, test } from "@playwright/test";
import { selectProfileByName } from "./navigation";

test("statistics update when a separate download check records a request", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.goto("/settings/operations/statistics");
  const total = page.locator(".stat-card strong").first();
  await expect(total).toBeVisible();
  const highlights = () => page.locator(".live-value, .request-history li").evaluateAll(
    nodes => nodes.filter(node => node.getAnimations().length).map(node => node.tagName),
  );
  expect(await highlights()).toEqual([]);
  const before = Number(await total.innerText());

  const response = await page.request.get("/api/torrents/downloads");
  expect(response.ok()).toBeTruthy();
  await expect(total).toHaveText(String(before + 1));
  const latest = page.locator(".request-history li").first();
  await expect(latest).toContainText("Check download progress");
  await expect(latest).toContainText("qBittorrent");
  expect(await highlights()).toEqual(expect.arrayContaining(["SPAN", "LI"]));
  await expect.poll(highlights).toEqual([]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect((await page.request.get("/api/torrents/downloads")).ok()).toBeTruthy();
  await expect(total).toHaveText(String(before + 2));
  expect(await highlights()).toEqual([]);
});

test("recent requests explain provider work, retries, local results and failures", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const now = Math.floor(Date.now() / 1000);
  const rows = [
    { show_name: "The Expanse", status_code: 200, duration_ms: 128, retry_count: 1 },
    { provider: "jackett", trigger: "torrent_search", status_code: 429, duration_ms: 54 },
    { trigger: "user_search", entity: "search", reason: "fresh cache" },
    { trigger: "manual_refresh", show_name: "Severance", reason: "conditional cache hit", status_code: 304, duration_ms: 68 },
    { provider: "qbittorrent", trigger: "download_status", status_code: 401, duration_ms: 16 },
    { trigger: "user_add", entity: "internal-id", reason: "shared metadata" },
    { reason: "provider backoff" },
    { reason: "request", duration_ms: 20000 },
    { reason: "response error", status_code: 200, duration_ms: 34 },
    { reason: "duplicate/coalesced" },
    { reason: "not due", entity: "shows" },
    { trigger: "legacy", reason: "legacy", entity: "opaque-id" },
    { provider: "tmdb-images", trigger: "image_cache", show_name: "Foundation", entity: "title:Foundation", status_code: 200 },
    { provider: "tvmaze-images", trigger: "image_cache", entity: "", status_code: 200 },
  ];
  let requests = 0;
  await page.route("**/api/statistics?*", (route) => {
    requests++;
    return route.fulfill({ json: {
      through_day: "2026-01-30",
      summary: [{
        provider: "tvmaze", requests: 11, successes: 10, failures: 1, retries: 1,
        rate_limited: 0, conditional_hits: 2, cache_hits: 3, avoided: 4, average_latency: 128,
      }],
      daily: [{ day: "2026-01-30", requests: 11, avoided: 4 }],
      states: [{ provider: "tvmaze", state: "healthy", blocked_until: now + 600 }],
      next_scans: [],
      requests: rows.map((row, id) => ({
        id, provider: "tvmaze", trigger: "scheduled_refresh", reason: "request",
        entity: "123", retry_count: 0, status_code: 0, duration_ms: 0,
        created_at: now - 60 * id, ...row,
      })),
    } });
  });
  await page.goto("/settings/operations/statistics");
  await expect(page.locator(".chart-axis")).toContainText("2026-01-01");
  await expect(page.locator(".stat-card strong")).toHaveText(["11", "4", "5", "1"]);
  await expect(page.getByRole("row", { name: /TVmaze/ })).toContainText("Paused");
  const history = page.getByRole("region", { name: "Recent requests" });
  const entries = history.getByRole("listitem");
  await expect(entries).toHaveCount(rows.length);
  await expect(entries.first().locator("strong")).toHaveText("The Expanse");
  await expect(entries.first()).toContainText("TVmaze · Scheduled metadata refresh");
  await expect(entries.first()).toContainText("HTTP 200 · 128 ms · Retry 1");
  await expect(entries.nth(2)).toContainText("Used cached data");
  await expect(entries.nth(2)).toContainText("No network request");
  await expect(entries.nth(2)).not.toContainText("0 ms");
  await expect(entries.nth(3)).toContainText("Provider confirmed cached data is current");
  await expect(entries.nth(3)).toContainText("HTTP 304");
  await expect(entries.nth(4)).toContainText("Check download progress");
  await expect(history).not.toContainText(/internal-id|opaque-id|scheduled_refresh|duplicate\/coalesced/);
  await expect(history).toContainText("Joined a request already in progress");
  await expect(history).toContainText("No shows due for a refresh");
  await expect(history).toContainText("Outcome unavailable");
  await expect(entries.nth(12).locator("strong")).toHaveText("Load artwork");
  await expect(entries.nth(12).locator("strong + span")).toHaveText("TMDB images · Foundation");
  await expect(entries.nth(13).locator("strong")).toHaveText("Load artwork");
  await expect(entries.nth(13).locator("strong + span")).toHaveText("TVmaze images");
  await expect(history).not.toContainText("title:Foundation");
  await page.setViewportSize({ width: 1440, height: 1250 });
  await history.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await history.screenshot({ path: "../docs/screenshots/recent-requests.png" });

  await history.getByRole("checkbox", { name: "Problems only" }).check();
  await expect(entries).toHaveCount(5);
  await expect(history).toContainText("Provider rate limit reached");
  await expect(history).toContainText("Access denied");
  await expect(history).toContainText("Requests temporarily paused");
  await expect(history).toContainText("No response received");
  await expect(history).toContainText("20 s");
  await expect(history).toContainText("Could not finish reading or saving the response");
  expect(requests).toBe(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "light" });
  await expect(entries.first()).toBeVisible();
  expect(await history.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 390, height: 1100 });
  await history.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await history.screenshot({ path: "../docs/screenshots/recent-requests-mobile.png", animations: "disabled" });

  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const boot = await response.json();
    boot.profile.locale = "uk";
    await route.fulfill({ response, json: boot });
  });
  await page.reload();
  const translated = page.getByRole("region", { name: "Останні запити" });
  await expect(translated).toContainText("Планове оновлення метаданих");
  await expect(translated).toContainText("Використано дані з кешу");
  await expect(translated).toContainText("Повторна спроба 1");
  await expect(translated).toContainText("Доступ заборонено");
  expect(await translated.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});
