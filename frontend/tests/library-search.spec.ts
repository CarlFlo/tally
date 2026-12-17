import { expect, test } from "@playwright/test";
import { selectProfileByName } from "./navigation";

test.beforeEach(async ({ page }) => {
  await selectProfileByName(page, "My profile");
});

test("My Shows distinguishes failed loads from filters and resets both controls", async ({ page }) => {
  let failing = true;
  await page.route("**/api/shows", (route) => failing
    ? route.fulfill({ status: 503, json: { error: "Try the library again" } })
    : route.fulfill({ json: [
        { id: "one", name: "One Story", status: "Running", favorite: 1, episode_count: 0, watched_count: 0 },
        { id: "two", name: "Another Story", status: "Running", favorite: 0, episode_count: 0, watched_count: 0 },
      ] }));
  await page.goto("/shows");
  await expect(page.getByRole("alert")).toContainText("Try the library again");
  await expect(page.locator(".library-empty")).toHaveCount(0);
  failing = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".show-card")).toHaveCount(2);
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.locator(".show-list .show-card")).toHaveCount(2);
  await page.getByLabel("Sort shows").selectOption("premiere");
  await page.getByRole("button", { name: "Grid view" }).click();
  await expect(page.locator(".show-grid .show-card")).toHaveCount(2);
  const status = page.getByLabel("Show status");
  const input = page.getByLabel("Filter your shows");
  await status.selectOption("Ended");
  const clear = page.getByRole("button", { name: "Clear filters" });
  await expect(clear).toBeVisible();
  await input.fill("  ONE  ");
  await clear.click();
  await expect(input).toBeFocused();
  await expect(status).toHaveValue("all");
  await expect(input).toHaveValue("");
  await expect(page.locator(".show-card")).toHaveCount(2);
  await input.fill("  ONE  ");
  await expect(page.locator(".show-card")).toHaveCount(1);
  await expect(page.locator(".show-card")).toContainText("One Story");
});

test("discovery removes outdated actions immediately and lets users cancel a pending search", async ({ page }) => {
  await page.route("**/api/shows/suggestions", (route) => route.fulfill({ json: [] }));
  const queries: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/shows/search?*", async (route) => {
    const term = new URL(route.request().url()).searchParams.get("q")!;
    queries.push(term);
    if (term === "Pending") await gate;
    if (term === "Error") return route.fulfill({ status: 503, json: { error: "Search unavailable" } });
    return route.fulfill({ json: [{ show: { id: 1, name: term }, followed: false }] });
  });
  await page.goto("/shows");
  await page.getByRole("button", { name: "Add show", exact: true }).click();
  const input = page.getByLabel("Search for a TV show");
  await input.fill("🎬");
  await expect(page.getByText("Keep typing")).toBeVisible();
  await input.fill("  First    result  ");
  await expect(page.locator(".search-show-card")).toContainText("First result");
  await input.fill("Pending");
  try {
    expect(await page.locator(".search-show-card").count()).toBe(0);
    await expect.poll(() => queries).toEqual(["First result", "Pending"]);
    const aborted = page.waitForEvent("requestfailed", (request) => request.url().endsWith("q=Pending"));
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(input).toBeFocused();
    await aborted;
  } finally {
    release();
  }
  await input.fill("Error");
  await expect(page.getByRole("alert")).toContainText("Search unavailable");
  await expect(page.getByText("No shows found")).toHaveCount(0);
});
