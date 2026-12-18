import { expect, test } from "@playwright/test";
import { selectProfileByName } from "./navigation";

test("statistics lists scroll independently with their controls outside", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const rows = Array.from({ length: 20 }, (_, id) => ({
    id: id + 1, provider: "tmdb", trigger: "image_cache", reason: "fresh cache",
    entity: "", status_code: 0, retry_count: 0, duration_ms: 0, created_at: 1700000000,
  })).reverse();
  await page.route("**/api/statistics?*", route => route.fulfill({ json: {
    through_day: "2026-01-30", summary: [], daily: [], states: [], requests: rows,
    next_scans: rows.map(row => ({ id: String(row.id), name: `Show ${row.id}`, next_check_at: row.created_at })),
  } }));
  await page.goto("/statistics");
  await expect(page.getByRole("heading", { name: "Next metadata checks" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: /Recent requests rows|Next metadata checks rows/ })).toHaveCount(0);
  const lists = [
    { list: page.getByRole("list", { name: "Recent requests" }), control: page.getByRole("combobox", { name: "Filter requests by provider" }) },
    { list: page.getByRole("region", { name: "Next metadata checks" }), control: page.getByRole("heading", { name: "Next metadata checks" }) },
  ];
  for (const [width, height] of [[1440, 600], [390, 420]]) {
    await page.setViewportSize({ width, height: 900 });
    const headings = await page.getByRole("heading", { name: /^(Recent requests|Next metadata checks)$/ })
      .evaluateAll(nodes => nodes.map(node => ({
        left: node.getBoundingClientRect().left,
        font: getComputedStyle(node).fontSize,
      })));
    expect(headings).toHaveLength(2);
    expect(headings[1]).toEqual(headings[0]);
    const [requests, checks] = await page.locator(".statistics-list-scroll").evaluateAll(lists =>
      lists.map(list => {
        const edge = list.getBoundingClientRect().left + list.clientLeft + list.clientWidth;
        return { edge, inset: edge - list.querySelector("time")!.getBoundingClientRect().right };
      }),
    );
    expect(checks.edge).toBeCloseTo(requests.edge, 0);
    expect(checks.inset).toBeCloseTo(requests.inset, 0);
    expect(checks.inset).toBeGreaterThanOrEqual(16);
    for (const [index, { list, control }] of lists.entries()) {
      const other = lists[1 - index].list;
      const otherTop = await other.evaluate(element => element.scrollTop);
      await expect(list).toHaveCSS("max-height", `${height}px`);
      await list.evaluate(element => { element.scrollTop = 0; });
      await list.focus();
      const controlTop = (await control.boundingBox())!.y;
      await page.keyboard.press("End");
      await expect.poll(() => list.evaluate(element =>
        Math.abs(element.scrollHeight - element.clientHeight - element.scrollTop),
      )).toBeLessThan(2);
      expect(await list.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      expect(await other.evaluate(element => element.scrollTop)).toBe(otherTop);
      expect((await control.boundingBox())!.y).toBeCloseTo(controlTop, 0);
    }
  }
});

test("recent request filters persist and live updates highlight matching downloads", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const { preferences } = await (await page.request.get("/api/bootstrap")).json();
  const { request_provider, request_activity, request_result, request_result_not } = preferences;
  try {
    const saved = await page.request.patch("/api/preferences", {
      headers: { "X-Tally-CSRF": "1" },
      data: { request_provider: "tmdb-images", request_activity: "all", request_result: "all", request_result_not: false },
    });
    expect(saved.ok()).toBeTruthy();
    expect((await page.request.get("/api/torrents/downloads")).ok()).toBeTruthy();
    await page.goto("/settings/operations/statistics");
    const provider = page.getByLabel("Filter requests by provider");
    const activity = page.getByLabel("Filter requests by activity");
    const result = page.getByRole("combobox", { name: "Filter requests by result" });
    const exclude = page.getByRole("button", { name: "Exclude the selected result" });
    await expect(provider).toHaveValue("tmdb");
    await expect(provider.locator('option[value$="-images"]')).toHaveCount(0);
    await expect(exclude).toBeDisabled();
    await provider.selectOption("qbittorrent");
    await expect(provider).toHaveValue("qbittorrent");
    await activity.selectOption("downloads");
    await expect(activity).toHaveValue("downloads");
    await result.selectOption("cached");
    await expect(page.getByText("No requests match these filters.")).toBeVisible();
    await exclude.click();
    const latest = page.locator(".request-history li").first();
    await expect(latest).toContainText("Check download progress");
    // Revealing an existing match by changing filters is not a new arrival.
    expect(await latest.evaluate(el => el.getAnimations().length)).toBe(0);
    await page.reload();
    await expect(provider).toHaveValue("qbittorrent");
    await expect(activity).toHaveValue("downloads");
    await expect(result).toHaveValue("cached");
    await expect(exclude).toHaveAttribute("aria-pressed", "true");
    await expect(latest).toContainText("Check download progress");
    const total = page.locator(".stat-card strong .live-value").first();
    const before = Number((await total.innerText()).replace(/\D/g, ""));
    const highlights = () => page.locator(".live-value, .request-history li").evaluateAll(
      nodes => nodes.filter(node => node.getAnimations().length).length,
    );
    expect(await highlights()).toBe(0);
    const checkDownload = async (expectedTotal: number) => {
      const previous = Number(await latest.getAttribute("data-request-id"));
      expect(previous).toBeGreaterThan(0);
      expect((await page.request.get("/api/torrents/downloads")).ok()).toBeTruthy();
      await expect.poll(async () => Number(await latest.getAttribute("data-request-id"))).toBeGreaterThan(previous);
      await expect(latest).toContainText("Check download progress");
      await expect(latest).toContainText("qBittorrent");
      await expect(total).toHaveText(expectedTotal.toLocaleString("en-GB"));
    };
    await checkDownload(before + 1);
    expect(await total.evaluate(el => el.getAnimations().length)).toBeGreaterThan(0);
    expect(await latest.evaluate(el => el.getAnimations().length)).toBeGreaterThan(0);
    await expect.poll(highlights).toBe(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await checkDownload(before + 2);
    expect(await highlights()).toBe(0);
    await page.setViewportSize({ width: 360, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await result.selectOption("all");
    await expect(exclude).toBeDisabled();
  } finally {
    const response = await page.request.patch("/api/preferences", {
      headers: { "X-Tally-CSRF": "1" },
      data: { request_provider, request_activity, request_result, request_result_not },
    });
    expect(response.ok()).toBeTruthy();
  }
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
    { provider: "tmdb", trigger: "artwork_match", show_name: "Foundation", entity: "title:Foundation", status_code: 200 },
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
  await expect(entries.nth(14).locator("strong")).toHaveText("Find show ID");
  await expect(entries.nth(14).locator("strong + span")).toHaveText("TMDB · Foundation");
  await expect(history).not.toContainText("title:Foundation");
  await page.setViewportSize({ width: 1440, height: 1250 });
  await history.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await history.screenshot({ path: "../docs/screenshots/recent-requests.png" });

  await expect(history.getByRole("checkbox", { name: "Problems only" })).toHaveCount(0);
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
  await expect(translated).toContainText("Пошук ідентифікатора серіалу");
  await expect(translated).toContainText("Планове оновлення метаданих");
  await expect(translated).toContainText("Використано дані з кешу");
  await expect(translated).toContainText("Повторна спроба 1");
  await expect(translated).toContainText("Доступ заборонено");
  expect(await translated.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});
