import { expect, test, type Page } from "@playwright/test";
import { openProfile, selectProfileByName } from "./navigation";

const artwork = {
  url: "https://static.tvmaze.com/uploads/images/original_untouched/1/1.jpg",
  width: 1920,
  height: 1080,
};
const headers = { "X-Tally-CSRF": "1" };

// Local image fixture with distinct light and dark areas. No external service
// should be contacted by the calendar or the browser tests.
async function landscape(page: Page, width = 1920, height = 1080) {
  const png = await page.evaluate(({ width, height }) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#102449");
    sky.addColorStop(0.52, "#ffaf76");
    sky.addColorStop(1, "#3296aa");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "white";
    ctx.beginPath();
    ctx.arc(width * 0.65, height * 0.38, height * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0c1834";
    ctx.beginPath();
    ctx.moveTo(0, height);
    ctx.lineTo(width * 0.25, height * 0.3);
    ctx.lineTo(width * 0.52, height * 0.68);
    ctx.lineTo(width, height * 0.47);
    ctx.lineTo(width, height);
    ctx.fill();
    return canvas.toDataURL();
  }, { width, height });
  return Buffer.from(png.split(",")[1], "base64");
}

test("calendar artwork saves independently and covers the main area without distortion", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const boot = await (await page.request.get("/api/bootstrap")).json();
  const original = boot.preferences;
  const png = await landscape(page);
  let lookups = 0;
  let downloads = 0;
  await page.route("**/api/calendar/backdrop*", (route) => {
    lookups++;
    return route.fulfill({ json: { artwork, next: 1 } });
  });
  await page.route("**/api/images?*", (route) => {
    if (new URL(route.request().url()).searchParams.get("url") !== artwork.url) return route.abort();
    downloads++;
    return route.fulfill({ contentType: "image/png", body: png });
  });
  const control = page.getByRole("checkbox", { name: "Calendar backdrop" });
  const image = page.locator(".calendar-backdrop");
  try {
    await page.request.patch("/api/preferences", {
      headers, data: { calendar_backdrop: false, calendar_view: "month", theme: "system" },
    });
    await page.goto("/calendar");
    await expect(page.locator(".today-cell")).toBeVisible();
    await expect(image).toHaveCount(0);
    expect(lookups).toBe(0);
    await page.goto("/account/preferences");
    await expect(control).toHaveCount(0);
    const tab = page.getByRole("link", { name: "Interface", exact: true });
    const name = page.getByRole("textbox", { name: "Display name" });
    await name.fill("Uncommitted profile draft");
    page.once("dialog", dialog => dialog.dismiss());
    await tab.click();
    await expect(name).toHaveValue("Uncommitted profile draft");
    await page.getByRole("button", { name: "Revert changes" }).click();
    await tab.click();
    await expect(tab).toHaveAttribute("aria-current", "page");
    await expect(control).not.toBeChecked();
    await control.click();
    await expect(control).toBeChecked();
    await page.reload();
    await expect(control).toBeChecked();
    await page.getByRole("link", { name: "Profile & preferences" }).click();
    await expect(name).toHaveValue(boot.profile.display_name);
    const now = new Date();
    const date = now.toISOString().slice(0, 10);
    await page.route("**/api/calendar?*", (route) => route.fulfill({ json: [
      { id: "pilot", show_id: "one", show_name: "Winter Light", season: 1, number: 1,
        airdate: date, airstamp: now.toISOString(), watched: 0, downloaded: 1 },
    ] }));
    await page.locator('#main-navigation a[href="/calendar"]').click();
    await expect(image).toBeVisible();
    await expect(page.locator(".calendar-episode")).toContainText("Winter Light");
    await expect(image).toHaveCSS("object-fit", "cover");
    await expect(image).toHaveCSS("pointer-events", "none");
    await expect(image).toHaveCSS("opacity", "0.18");
    await expect(image).toHaveCSS("animation-name", "calendar-arrival");
    await image.evaluate(img => img.getAnimations().forEach(animation => animation.finish()));
    const layer = page.locator(".calendar-scenery");
    await expect(layer).toHaveAttribute("aria-hidden", "true");
    const main = page.locator("#main");
    expect(await layer.boundingBox()).toEqual(await main.boundingBox());
    expect(await image.boundingBox()).toEqual(await main.boundingBox());
    for (const scheme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: "../docs/screenshots/calendar-art-" + scheme + ".png", animations: "disabled" });
    }
    await page.getByRole("button", { name: "Next period" }).click();
    await page.getByRole("button", { name: "Previous period" }).click();
    await page.setViewportSize({ width: 1100, height: 500 });
    await page.evaluate(() => window.scrollTo({ top: 160, behavior: "instant" }));
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const header = (await page.locator(".topbar").boundingBox())!;
    const scrolled = (await image.boundingBox())!;
    expect(scrolled.y).toBe(header.height);
    expect(scrolled.y + scrolled.height).toBe(500);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(image).toBeVisible();
    expect(await layer.boundingBox()).toEqual(await main.boundingBox());
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await page.screenshot({ path: "../docs/screenshots/calendar-art-mobile.png", animations: "disabled" });
    expect(lookups).toBe(1);
    expect(downloads).toBe(1);
    await page.goto("/account/interface");
    await control.click();
    await expect(control).not.toBeChecked();
    await page.goto("/calendar");
    await expect(page.locator(".today-cell")).toBeVisible();
    await expect(image).toHaveCount(0);
    expect(lookups).toBe(1);
  } finally {
    const restored = await page.request.patch("/api/preferences", { headers, data: {
      calendar_backdrop: original.calendar_backdrop, theme: original.theme, calendar_view: original.calendar_view,
    } });
    expect(restored.ok()).toBe(true);
  }
});

test("artwork rotates on reload and return to Calendar, staying put between periods", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.addInitScript(() => {
    document.addEventListener("transitionend", (event) => {
      if (event.propertyName !== "opacity" || !(event.target instanceof HTMLImageElement)) return;
      if (!event.target.classList.contains("calendar-backdrop")) return;
      document.documentElement.dataset.lastFade = getComputedStyle(event.target).opacity;
    });
  });
  const png = await landscape(page);
  await page.route("**/api/calendar/backdrop*", (route) => {
    const start = Number(new URL(route.request().url()).searchParams.get("start"));
    const url = artwork.url.replace("1.jpg", (start + 1) + ".jpg");
    return route.fulfill({ json: { artwork: { ...artwork, url }, next: start + 1 } });
  });
  await page.route("**/api/images?*", (route) => route.fulfill({ contentType: "image/png", body: png }));
  const image = page.locator(".calendar-backdrop.ready");
  await page.goto("/calendar");
  await expect(image).toHaveAttribute("src", /1\.jpg$/);
  await page.getByRole("button", { name: "Next period" }).click();
  await expect(image).toHaveAttribute("src", /1\.jpg$/);
  await page.reload();
  await expect(image).toHaveAttribute("src", /2\.jpg$/);
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-last-fade", "0.18");
  await openProfile(page);
  expect(await image.count()).toBe(0);
  await expect(root).toHaveAttribute("data-last-fade", "0.18");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator('#main-navigation a[href="/calendar"]').click();
  await expect(image).toHaveAttribute("src", /3\.jpg$/);
  await expect(image).toHaveCSS("transition-duration", "0s");
  await expect(image).toHaveCSS("animation-name", "none");
  await expect(image).toHaveCSS("opacity", "0.18");
  await openProfile(page);
  await expect(image).toHaveCount(0);
});

test("wide calendars center the original artwork with feathered edges and no upscaling", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const png = await landscape(page);
  await page.route("**/api/calendar/backdrop*", route => route.fulfill({ json: { artwork, next: 1 } }));
  await page.route("**/api/images?*", route => route.fulfill({ contentType: "image/png", body: png }));
  await page.setViewportSize({ width: 3440, height: 1440 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/calendar");
  const image = page.locator(".calendar-backdrop.ready");
  await expect(image).toHaveCSS("opacity", "0.18");
  await expect(image).toHaveCSS("mask-image", /linear-gradient.*transparent|linear-gradient.*rgba\(0, 0, 0, 0\)/);
  const main = (await page.locator("#main").boundingBox())!;
  const art = (await image.boundingBox())!;
  expect(art.width).toBe(artwork.width);
  expect(art.height).toBe(artwork.height);
  expect(art.x + art.width / 2).toBeCloseTo(main.x + main.width / 2);
  expect(art.y + art.height / 2).toBeCloseTo(main.y + main.height / 2);
  await page.screenshot({ path: "../docs/screenshots/calendar-art-wide.png" });
});

test("a missing primary background tries one validated alternate from the other provider", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const png = await landscape(page);
  const primary = { ...artwork, url: "https://image.tmdb.org/t/p/original/one.jpg", context: "primary-context" };
  const alternate = { ...artwork, url: "https://assets.fanart.tv/fanart/tv/1/showbackground/two.jpg", context: "alternate-context" };
  const lookups: string[] = [];
  await page.route("**/api/calendar/backdrop*", route => {
    const params = new URL(route.request().url()).searchParams;
    lookups.push(params.toString());
    return route.fulfill({ json: params.has("fallback")
      ? { artwork: alternate, next: 3 }
      : { artwork: primary, fallback: "fanart", next: 3 } });
  });
  const requests: { url: string; context: string | null }[] = [];
  await page.route("**/api/images?*", route => {
    const params = new URL(route.request().url()).searchParams;
    const url = params.get("url")!;
    if (url !== primary.url && url !== alternate.url) return route.abort();
    requests.push({ url, context: params.get("artwork_context") });
    return url === primary.url
      ? route.fulfill({ status: 404 })
      : route.fulfill({ contentType: "image/png", body: png });
  });
  await page.goto("/calendar");
  await expect(page.locator(".calendar-backdrop.ready")).toHaveAttribute("src", /two\.jpg&artwork_context=alternate-context$/);
  expect(requests).toEqual([primary, alternate].map(({ url, context }) => ({ url, context })));
  expect(lookups).toEqual(["start=0", "start=2&fallback=fanart"]);
});

test("missing, broken or substituted artwork leaves the calendar unchanged", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const boot = await response.json();
    Object.assign(boot.preferences, { calendar_backdrop: true, calendar_view: "month" });
    await route.fulfill({ response, json: boot });
  });
  const tiny = await landscape(page, 320, 180);
  let mode = "missing";
  await page.route("**/api/calendar/backdrop*", (route) => route.fulfill({
    json: { artwork: mode === "missing" ? null : artwork, next: 1 },
  }));
  await page.route("**/api/images?*", (route) => mode === "broken"
    ? route.fulfill({ status: 502, body: "unavailable" })
    : route.fulfill({ contentType: "image/png", body: tiny }));
  for (mode of ["missing", "broken", "substituted"]) {
    const response = page.waitForResponse("**/api/calendar/backdrop*");
    await page.goto("/calendar");
    await response;
    const image = page.locator(".calendar-backdrop");
    if (mode === "missing") await expect(image).toHaveCount(0);
    else {
      await expect(image).toHaveJSProperty("complete", true);
      await expect(image).toBeHidden();
    }
    await expect(page.locator(".today-cell")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
});
