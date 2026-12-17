import { test, expect } from "@playwright/test";
import { selectProfileByName } from "./navigation";

test("Artwork saves private credentials independently and credits stay outside the footer", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  const path = "/api/settings/artwork";
  const read = async () => (await page.request.get(path)).json();
  const initial = await read();
  expect(initial.secrets_configured).toEqual({ tmdb: false, fanart: false });
  try {
    await page.goto("/admin/configuration/integrations/artwork");
    await expect(page.getByRole("link", { name: "Artwork", exact: true })).toHaveAttribute("aria-current", "page");
    const tmdb = page.getByLabel("TMDB API read access token", { exact: true });
    const fanart = page.getByLabel("Fanart.tv project API key", { exact: true });
    const save = page.getByRole("button", { name: "Save changes" });
    await tmdb.fill("fixture-read-token");
    await fanart.fill("fixture-project-key");
    await expect(tmdb).toHaveClass(/concealed-secret/);
    expect((await read()).revision).toBe(initial.revision);
    await page.getByRole("button", { name: "Revert changes" }).click();
    await expect(tmdb).toHaveValue("");
    await tmdb.fill("fixture-read-token");
    await fanart.fill("fixture-project-key");
    await save.click();
    const remove = page.getByRole("checkbox", { name: /Clear saved TMDB/ });
    await expect(remove).toBeVisible();
    await page.reload();
    await expect(tmdb).toHaveValue("");
    await expect(fanart).toHaveValue("");
    expect(JSON.stringify(await read())).not.toContain("fixture-");
    await remove.check();
    await save.click();
    await expect(remove).toHaveCount(0);
    expect((await read()).secrets_configured).toEqual({ tmdb: false, fanart: true });
    const footer = page.locator("footer");
    await expect(footer).not.toContainText(/TVmaze/i);
    await footer.getByRole("button", { name: "Credits" }).click();
    const credits = page.getByRole("dialog", { name: "Credits" });
    await expect(credits).toContainText("This product uses the TMDB API");
    await expect.poll(() => credits.getByRole("img", { name: "TMDB" }).evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(credits.getByRole("link", { name: "Fanart.tv" })).toBeVisible();
    await expect(footer.getByRole("link")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(credits).toHaveCount(0);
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
  await page.goto("/admin/configuration/integrations/artwork");
  const tmdb = page.getByRole("button", { name: "Test credentials for TMDB" });
  const fanart = page.getByRole("button", { name: "Test credentials for Fanart.tv" });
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
  await page.goto("/admin/configuration/integrations/artwork");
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
