import { expect, test, type Route } from "@playwright/test";
import { selectProfileByName } from "./navigation";

test("calendar lists wait for the first response before showing empty states", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.route("**/api/bootstrap", async route => {
    const response = await route.fetch();
    const boot = await response.json();
    boot.preferences.calendar_view = "agenda";
    await route.fulfill({ response, json: boot });
  });
  const gate = Promise.withResolvers<void>();
  await page.route("**/api/calendar?*", async route => {
    await gate.promise;
    await route.fulfill({ json: [] });
  });
  await page.goto("/calendar");
  try {
    await expect(page.locator(".agenda .skeleton-releases")).toBeVisible();
    await expect(page.locator(".horizon-scroll .skeleton-releases")).toBeVisible();
    await expect(page.locator(".rail-empty")).toHaveCount(0);
    await expect(page.getByText("No episodes in this date range")).toHaveCount(0);
  } finally {
    gate.resolve();
  }
  await expect(page.locator(".rail-empty")).toBeVisible();
  await expect(page.getByText("No episodes in this date range")).toBeVisible();
  await expect(page.locator(".skeleton-releases")).toHaveCount(0);
});

test("show details keep the back link and poster in place", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const details = Promise.withResolvers<Route>();
  await page.route("**/api/shows/one", route => details.resolve(route));
  await page.goto("/shows/one");
  await expect(page.locator(".skeleton-details")).toBeVisible();
  const back = page.locator(".back-link");
  const poster = page.locator(".show-detail-hero .poster");
  const before = await poster.boundingBox();
  await back.focus();
  await (await details.promise).fulfill({ json: {
    show: { id: "one", name: "One", status: "Ended", genres: "[]" },
    episodes: [], seasons: [], external_ids: [],
  } });
  await expect(page.getByRole("heading", { name: "One." })).toBeVisible();
  await expect(back).toBeFocused();
  expect(await poster.boundingBox()).toEqual(before);
});

for (const mobile of [false, true]) {
  test(`poster handoff preserves positions on ${mobile ? "mobile with reduced motion" : "desktop"}`, async ({ page }) => {
    if (mobile) {
      await page.setViewportSize({ width: 375, height: 760 });
      await page.emulateMedia({ reducedMotion: "reduce" });
    }
    await selectProfileByName(page, "My profile");
    const library = Promise.withResolvers<Route>();
    const search = Promise.withResolvers<Route>();
    const artwork = Promise.withResolvers<Route>();
    await page.route("**/api/shows", route => library.resolve(route));
    await page.route("**/api/shows/suggestions", route => route.fulfill({ json: [] }));
    await page.route("**/api/shows/search?*", route => search.resolve(route));
    await page.route("**/api/images?*", route => artwork.resolve(route));
    await page.goto("/shows");
    const placeholder = page.locator(".skeleton-card .poster").first();
    await expect(placeholder).toBeVisible();
    const libraryBox = await placeholder.boundingBox();
    await (await library.promise).fulfill({ json: [
      { id: "one", name: "One", status: "Ended", episode_count: 1, watched_count: 0 },
    ] });
    expect(await page.locator(".show-card .poster").boundingBox()).toEqual(libraryBox);

    await page.getByRole("button", { name: "Add show", exact: true }).click();
    const input = page.getByLabel("Search for a TV show");
    const anchor = await input.boundingBox();
    await input.fill("A");
    await expect(page.getByText("Keep typing")).toBeVisible();
    expect(await input.boundingBox()).toMatchObject({ y: anchor!.y });
    await input.fill("Another");
    await expect(placeholder).toBeVisible();
    const box = await placeholder.boundingBox();
    const surface = page.locator(".discovery-dialog .handoff");
    await expect(surface).toHaveAttribute("aria-busy", "true");
    const sweep = mobile ? "none" : "skeleton-sweep";
    await expect(placeholder).toHaveCSS("animation-name", sweep, { pseudo: "after" });
    const lines = surface.locator(".skeleton-card").first().locator(".skeleton-line");
    await expect(lines).toHaveCount(2);
    for (const line of await lines.all()) {
      await expect(line).toHaveCSS("animation-name", sweep, { pseudo: "after" });
    }
    await (await search.promise).fulfill({ json: [{
      show: { id: 2, name: "Another", image: { medium: "https://static.tvmaze.com/test.jpg" } },
      followed: false,
    }] });
    const poster = page.locator(".search-show-card .poster");
    await expect(surface).toHaveAttribute("aria-busy", "false");
    await expect(surface).toHaveCSS("transition-duration", mobile ? "0s" : "0.18s");
    expect(await poster.boundingBox()).toEqual(box);
    const image = poster.locator("img");
    await expect(image).toHaveCSS("opacity", "0");
    await expect(poster).toHaveCSS("animation-name", sweep, { pseudo: "after" });
    await (await artwork.promise).fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"/>',
    });
    await expect(image).toHaveCSS("opacity", "1");
    await expect(poster).toHaveCSS("animation-name", "none", { pseudo: "after" });
    await expect(image).toHaveCSS("transition-duration", mobile ? "0s" : "0.18s");
    expect(await poster.boundingBox()).toEqual(box);
    expect(await input.boundingBox()).toMatchObject({ y: anchor!.y });
    await expect(input).toBeFocused();
  });
}
