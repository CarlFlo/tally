import { test, expect } from "@playwright/test";
import { selectProfileByName } from "./navigation";

test("Artwork saves credentials independently and About contains the version and credits", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const path = "/api/settings/artwork";
  const read = async () => (await page.request.get(path)).json();
  const initial = await read();
  expect(initial.secrets_configured).toEqual({ tmdb: false, fanart: false });
  try {
    await page.goto("/settings/integrations/artwork");
    await expect(page.getByRole("link", { name: "Artwork", exact: true })).toHaveAttribute("aria-current", "page");
    const tmdb = page.getByLabel("TMDB API read access token", { exact: true });
    const fanart = page.getByLabel("Fanart.tv project API key", { exact: true });
    const save = page.getByRole("button", { name: "Save changes" });
    const remove = page.getByRole("button", { name: "Reset TMDB credentials" });
    const other = page.getByRole("button", { name: "Reset Fanart.tv credentials" });
    await expect(remove).toHaveCount(0);
    await expect(other).toHaveCount(0);
    await tmdb.fill("fixture-read-token");
    await fanart.fill("fixture-project-key");
    await expect(tmdb).toHaveClass(/concealed-secret/);
    expect((await read()).revision).toBe(initial.revision);
    await page.getByRole("button", { name: "Revert changes" }).click();
    await expect(tmdb).toHaveValue("");
    await tmdb.fill("fixture-read-token");
    await fanart.fill("fixture-project-key");
    await save.click();
    await expect(remove).toBeVisible();
    await page.reload();
    await expect(tmdb).toHaveValue("");
    await expect(fanart).toHaveValue("");
    expect(JSON.stringify(await read())).not.toContain("fixture-");
    await remove.click();
    await expect(remove).toHaveCount(0);
    await expect(tmdb).toBeDisabled();
    await expect(page.getByRole("button", { name: "Test connection to TMDB" })).toBeDisabled();
    await expect(other).toBeVisible();
    expect((await read()).secrets_configured).toEqual({ tmdb: true, fanart: true });
    await page.getByRole("button", { name: "Revert changes" }).click();
    await expect(tmdb).toBeEnabled();
    await remove.click();
    await save.click();
    await expect(page.locator(".toast")).toHaveText("Artwork settings saved");
    const toast = (await page.locator(".toast").boundingBox())!;
    expect(toast.x + toast.width).toBeGreaterThan(1400);
    expect(toast.y + toast.height).toBeGreaterThan(960);
    await expect(remove).toHaveCount(0);
    expect((await read()).secrets_configured).toEqual({ tmdb: false, fanart: true });
    await expect(page.locator("footer")).toHaveCount(0);
    const { version } = await (await page.request.get("/api/bootstrap")).json();
    await expect(page.locator(".page-heading")).not.toContainText(version);
    await expect(page.getByText("This product uses the TMDB API")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Credits", exact: true })).toHaveCount(0);
    await page.getByRole("group", { name: "Administration" }).getByRole("link", { name: "About" }).click();
    await expect(page).toHaveURL(/\/settings\/administration\/about$/);
    const attribution = page.locator(".settings-content");
    await expect(attribution.getByText(`Version ${version}`, { exact: true })).toBeVisible();
    await expect(attribution.getByRole("heading", { name: "Credits" })).toBeVisible();
    await expect(attribution.getByRole("link", { name: "TVmaze" })).toBeVisible();
    await expect(attribution.getByRole("link", { name: "CC BY-SA" })).toBeVisible();
    await expect(attribution).toContainText("This product uses the TMDB API");
    await expect.poll(() => attribution.getByRole("img", { name: "TMDB" }).evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(attribution.getByRole("link", { name: "Fanart.tv", exact: true })).toBeVisible();
  } finally {
    const saved = await read();
    const result = await page.request.put(path, {
      headers: { "X-Tally-CSRF": "1" },
      data: { revision: saved.revision, data: {}, clear_secrets: { tmdb: true, fanart: true } },
    });
    expect(result.ok()).toBe(true);
  }
});

test("artwork credentials test independently without saving drafts", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const saved = async () => (await page.request.get("/api/settings/artwork")).json();
  const before = await saved();
  const sent: unknown[] = [];
  await page.route("**/api/settings/artwork/test", route => {
    const body = route.request().postDataJSON();
    sent.push(body);
    return route.fulfill({ json: { status: body.provider === "tmdb" ? "valid" : "rejected" } });
  });
  await page.goto("/settings/integrations/artwork");
  const tmdb = page.getByRole("button", { name: "Test connection to TMDB" });
  const fanart = page.getByRole("button", { name: "Test connection to Fanart.tv" });
  const token = page.getByLabel("TMDB API read access token", { exact: true });
  await expect(tmdb).toBeDisabled();
  await token.fill("draft-token");
  await tmdb.click();
  await expect(page.getByText("Credentials accepted")).toBeVisible();
  await page.getByLabel("Fanart.tv project API key", { exact: true }).fill("draft-key");
  await fanart.click();
  await expect(page.getByText(/Credentials rejected/)).toBeVisible();
  await token.fill("changed");
  await expect(page.getByText("Credentials accepted")).toHaveCount(0);
  await expect(page.getByText(/Credentials rejected/)).toBeVisible();
  expect(sent).toEqual([{ provider: "tmdb", credential: "draft-token" }, { provider: "fanart", credential: "draft-key" }]);
  expect(await saved()).toEqual(before);
});

test("artwork storage refreshes and clearing requires confirmation without losing a draft", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  let cleared = 0;
  let updated = false;
  const empty = { count: 0, bytes: 0 };
  await page.route("**/api/settings/artwork/cache", route => {
    if (route.request().method() === "DELETE") cleared++;
    return route.fulfill({ json: {
      backdrops: cleared ? empty : { count: 2, bytes: 3145728 },
      posters: cleared ? empty : { count: updated ? 6 : 5, bytes: 1048576 },
      listings: cleared ? empty : { count: 4, bytes: 10240 },
      legacy: empty,
    } });
  });
  const connected = page.waitForResponse("**/api/events");
  await page.goto("/settings/integrations/artwork");
  await connected;
  const panel = page.getByRole("region", { name: "Artwork cache" });
  await expect(panel).toContainText("7 image files");
  await expect(panel).toContainText("4.0 MB");
  await expect(panel).toContainText("10.0 KB");
  const draft = page.getByLabel("TMDB API read access token", { exact: true });
  await draft.fill("unsaved");
  await expect(panel.getByRole("button", { name: "Refresh" })).toHaveCount(0);
  updated = true;
  // An independent API client triggers the real live stream on the fixture server.
  const result = await page.request.delete("/api/settings/artwork/cache", { headers: { "X-Tally-CSRF": "1" } });
  expect(result.ok()).toBe(true);
  await expect(panel).toContainText("8 image files");
  const clear = panel.getByRole("button", { name: "Clear artwork cache" });
  await clear.click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(cleared).toBe(0);
  await page.setViewportSize({ width: 375, height: 812 });
  await clear.click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(clear).toBeDisabled();
  await expect(panel).toContainText("0 image files");
  expect(cleared).toBe(1);
  await expect(draft).toHaveValue("unsaved");
  const notice = page.locator(".toast");
  await expect(notice).toBeInViewport({ ratio: 1 });
  const toast = (await notice.boundingBox())!;
  const bar = (await page.locator(".has-unsaved-changes").boundingBox())!;
  expect(toast.y).toBeGreaterThan(400);
  expect(toast.y + toast.height).toBeLessThan(bar.y);
  expect(toast.x + toast.width).toBeGreaterThan(345);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("posters use the configured provider and fall back only after a failed image", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const fallback = "https://static.tvmaze.com/uploads/images/backup.jpg";
  await page.route("**/api/bootstrap", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), artwork_revision: 7 } });
  });
  await page.route("**/api/shows", route => route.fulfill({ json: [
    { id: "one", name: "First", image: fallback, genres: "[]", status: "Ended" },
    { id: "two", name: "Second", image: fallback, genres: "[]", status: "Ended" },
  ] }));
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/ScL1WQAAAABJRU5ErkJggg==", "base64");
  const localImage = { contentType: "image/png", body: png };
  let fallbacks = 0;
  await page.route("**/api/images/poster?*", route =>
    new URL(route.request().url()).searchParams.get("show") === "one"
      ? route.fulfill(localImage)
      : route.fulfill({ status: 404 }));
  await page.route("**/api/images?*", route => {
    fallbacks++;
    return route.fulfill(localImage);
  });
  await page.goto("/shows");
  const first = page.locator('a[href="/shows/one"] img');
  const second = page.locator('a[href="/shows/two"] img');
  await expect(first).toHaveAttribute("src", "/api/images/poster?show=one&revision=7");
  await expect(second).toHaveAttribute("src", "/api/images?url=" + encodeURIComponent(fallback) + "&show=two");
  await expect(first).toHaveJSProperty("naturalWidth", 1);
  expect(fallbacks).toBe(1);
});
