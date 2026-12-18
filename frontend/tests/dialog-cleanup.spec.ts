import { test, expect } from "@playwright/test";
import { selectProfileByName } from "./navigation";

test("navigation closes the actual modal element before discarding it", async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.goto("/calendar");
  await page.locator('#main-navigation a[href="/shows"]').click();
  await page.getByRole("button", { name: "Add show", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const dialog = await page.getByRole("dialog").elementHandle();
  await page.goBack();
  await expect(page).toHaveURL("/calendar");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await dialog!.evaluate((element) => (element as HTMLDialogElement).open)).toBe(false);
  await page.getByRole("button", { name: "Add show", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Search for a TV show" })).toBeFocused();
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.locator('#main-navigation a[href="/search"]').click();
  await page.getByRole("textbox", { name: "Torrent search query" }).fill("still interactive");
});
