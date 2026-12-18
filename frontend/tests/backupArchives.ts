import { expect, type Locator, type Page } from "@playwright/test";

type Archive = { id: string; filename: string; kind: string };

export async function createBackup(page: Page, automaticJob?: Locator) {
  const kind = automaticJob ? "auto" : "manual";
  async function archives(): Promise<Archive[]> {
    const response = await page.request.get("/api/backups");
    expect(response.ok()).toBeTruthy();
    return (await response.json()).records ?? [];
  }
  const existing = new Set((await archives()).map(record => record.id));
  if (automaticJob) {
    await automaticJob.getByRole("button", { name: "Run now", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Create manual backup", exact: true }).click();
  }
  let filename = "";
  await expect.poll(async () => {
    const created = (await archives()).find(record => record.kind === kind && !existing.has(record.id));
    filename = created?.filename ?? "";
    return filename;
  }, { timeout: 15_000 }).not.toBe("");
  if (automaticJob) await page.goto("/settings/maintenance/backups");
  const row = page.locator(".backup-row").filter({ hasText: filename });
  await expect(row).toContainText(automaticJob ? "Automatic" : "Manual", { timeout: 15_000 });
  return row;
}
