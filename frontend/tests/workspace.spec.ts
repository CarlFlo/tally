import { test, expect } from "@playwright/test";
import { openJobs, openProfileMenu, selectProfileByName } from "./navigation";
const headers = { "X-Tally-CSRF": "1" };

test.beforeEach(async ({ page }) => {
  await selectProfileByName(page, "My profile");
  await page.request.patch("/api/preferences", {
    headers,
    data: {
      bell_categories: [
        "scheduled_job_failures",
        "backup_failures",
        "episode_releases",
        "provider_api_failures",
        "torrent_client_failures",
      ],
    },
  });
});

test("a failed Jobs switch restores the saved value without creating a draft", async ({ page }) => {
  await page.goto("/settings/operations/jobs");
  const toggle = page.getByLabel("Run Maintenance automatically");
  const enabled = await toggle.isChecked();
  await page.route("**/api/settings/scheduling", route =>
    route.fulfill({ status: 409, json: { error: "Schedule changed elsewhere" } }));
  await toggle.click();
  await expect(page.locator(".toast")).toContainText("Schedule changed elsewhere");
  await expect(toggle).toBeEnabled();
  await expect(toggle).toBeChecked({ checked: enabled });
  await expect(page.locator(".has-unsaved-changes")).toHaveCount(0);
});

test("mobile navigation stays reachable across views and preserves the header", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calendar");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link")).toHaveCount(4);
  for (const name of ["My shows", "Calendar"]) {
    const link = nav.getByRole("link", { name, exact: true });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const box = (await nav.boundingBox())!;
    expect(box.y + box.height).toBe(844);
    await expect(page.locator(".topbar-right")).toBeInViewport();
    await expect(page.locator("footer")).toHaveCount(0);
    if (name === "Calendar") {
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page.locator(".calendar-board")).toBeInViewport({ ratio: 1 });
    }
  }
  await page.setViewportSize({ width: 1400, height: 844 });
  expect((await nav.boundingBox())!.y).toBeLessThan(64);
  await expect(nav.locator('a[aria-current="page"]')).toBeVisible();
});

test("header appearance and Account share the saved theme without saving profile drafts", async ({ page }) => {
  const initial = await (await page.request.get("/api/bootstrap")).json();
  const header = page.locator(".topbar");
  const trigger = header.getByRole("button", { name: "Appearance" });
  const picker = header.getByRole("group", { name: "Appearance" });
  const account = page.getByRole("main").getByRole("group", { name: "Appearance" });
  const root = page.locator("html");
  try {
    await page.goto("/account/preferences");
    const name = page.getByRole("textbox", { name: "Display name" });
    await name.fill("Uncommitted draft");
    await trigger.press("Enter");
    await expect(picker.getByRole("button", { pressed: true })).toHaveCount(1);
    await page.keyboard.press("Tab");
    await expect(picker.getByRole("button", { name: "System" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(picker).toBeHidden();

    await trigger.click();
    await picker.getByRole("button", { name: "Light" }).click();
    await expect(trigger).toBeFocused();
    await expect(root).toHaveAttribute("data-theme", "light");
    await expect(name).toHaveValue("Uncommitted draft");
    await expect(account).toHaveCount(0);
    await page.getByRole("button", { name: "Revert changes" }).click();
    await page.getByRole("link", { name: "Interface", exact: true }).click();
    await expect(account.getByRole("button", { name: "Light", pressed: true })).toBeVisible();
    await account.getByRole("button", { name: "Dark" }).click();
    await expect(root).toHaveAttribute("data-theme", "dark");
    await trigger.click();
    await expect(picker.getByRole("button", { name: "Dark", pressed: true })).toBeVisible();
    await picker.getByRole("button", { name: "System" }).click();
    await expect(root).toHaveAttribute("data-theme", "system");
    await expect(account.getByRole("button", { name: "System", pressed: true })).toBeVisible();
    await page.reload();
    await expect(trigger).toHaveAttribute("title", /System/);
    const saved = await (await page.request.get("/api/bootstrap")).json();
    expect(saved.preferences.theme).toBe("system");
    expect(saved.browser_theme).toBe(initial.browser_theme);
    expect(saved.profile.display_name).toBe(initial.profile.display_name);
  } finally {
    const restored = await page.request.patch("/api/preferences", {
      headers,
      data: { theme: initial.preferences.theme },
    });
    expect(restored.ok()).toBe(true);
  }
});

test("mobile header menus stay in view and a rejected appearance change keeps the saved theme", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/calendar");
  const header = page.locator(".topbar");
  const bell = header.getByRole("button", { name: /^Notifications/ });
  const trigger = header.getByRole("button", { name: "Appearance" });
  const profile = header.getByRole("button", { name: "Open profile menu" });
  await expect(trigger).toBeVisible();
  const [left, middle, right] = await Promise.all([
    bell.boundingBox(), trigger.boundingBox(), profile.boundingBox(),
  ]);
  expect(left!.x + left!.width).toBeLessThanOrEqual(middle!.x);
  expect(middle!.x + middle!.width).toBeLessThanOrEqual(right!.x);
  expect(right!.x + right!.width).toBeLessThanOrEqual(320);
  await bell.click();
  const inbox = header.getByRole("region", { name: "Notifications" });
  await expect(inbox).toBeInViewport({ ratio: 1 });
  await trigger.click();
  await expect(inbox).toBeHidden();
  const picker = header.getByRole("group", { name: "Appearance" });
  await expect(picker).toBeInViewport({ ratio: 1 });
  const theme = await page.locator("html").getAttribute("data-theme");
  await page.route("**/api/preferences", (route) =>
    route.fulfill({ status: 500, json: { error: "Could not save theme" } }),
  );
  await picker.getByRole("button", { pressed: false }).first().click();
  await expect(page.getByRole("alert")).toContainText("Could not save theme");
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme!);
  await page.getByRole("alert").getByRole("button", { name: "Dismiss notification" }).click();
  await trigger.click();
  await profile.click();
  await expect(picker).toBeHidden();
  await expect(header.getByRole("navigation", { name: "Profile menu" })).toBeInViewport({ ratio: 1 });
});

test("header navigation, persistent inbox, compact schedules, and downloadable backups", async ({
  page,
}) => {
  const profileResponse = await page.request.post("/api/profiles", {
    headers,
    data: { name: "Delete style fixture", avatar: "mint" },
  });
  expect(profileResponse.ok()).toBe(true);
  const profileFixture = await profileResponse.json();
  await page.goto("/settings/administration/profiles");
  const profileDelete = page.getByRole("button", {
    name: "Delete Delete style fixture",
    exact: true,
  });
  await expect(profileDelete).toContainText("Delete");
  await expect(profileDelete).toHaveClass(/button/);
  await expect(profileDelete).toHaveClass(/danger/);
  await page.locator("html").evaluate((element) => {
    element.dataset.profileDeletePageMarker = "stable";
  });
  await profileDelete.click();
  await expect(
    page.getByRole("dialog", { name: "Delete Delete style fixture?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/administration\/profiles$/);
  await expect(page.locator(".profile-settings-list")).not.toContainText(
    "Delete style fixture",
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-profile-delete-page-marker",
    "stable",
  );
  await expect(page.locator(".profile-settings-list")).toContainText(
    "admin · Current profile",
  );
  const profileStillExists = (
    await (await page.request.get("/api/bootstrap")).json()
  ).profiles.some((profile: any) => profile.id === profileFixture.id);
  expect(profileStillExists).toBe(false);
  await expect(page.locator(".topbar").getByRole("link")).toHaveCount(5);
  await expect(page.locator("footer")).toHaveCount(0);
  await expect(
    page
      .locator(".topbar")
      .getByRole("button", { name: "Add show", exact: true }),
  ).toHaveCount(0);
  await openJobs(page);
  await expect(
    page.getByRole("navigation", { name: "Deployment settings" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Statistics", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/operations\/statistics$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/settings\/operations\/jobs$/);
  await openProfileMenu(page);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Open profile menu" }),
  ).toBeFocused();
  await expect(page.locator("#profile-menu")).toHaveCount(0);

  await page.request.patch("/api/preferences", {
    headers,
    data: { timezone: "America/New_York", time_format: "24h" },
  });
  await page.goto("/settings/maintenance/schedules");
  const editor = page
    .locator(".job-card")
    .filter({
      has: page.getByRole("heading", { name: "Metadata sync", exact: true }),
    });
  await expect(page).toHaveURL("/settings/operations/jobs");
  await expect(editor).toContainText("TVmaze");
  await editor.getByRole("button", { name: "Edit schedule" }).click();
  const deploymentSettings = await (await page.request.get("/api/settings")).json();
  await expect(page.getByText(
    `Schedules use server time (${deploymentSettings.timezone}). Run times appear in your time zone.`,
    { exact: true },
  )).toBeVisible();
  const stored = (
    await (await page.request.get("/api/settings/scheduling")).json()
  ).find((job: any) => job.key === "metadata");
  await editor.getByLabel("Cron expression").fill("20 * * * *");
  await editor.getByLabel("Run Metadata sync automatically").setChecked(!stored.enabled);
  await expect(page.getByRole("status")).toContainText(
    stored.enabled ? "Metadata sync disabled" : "Metadata sync enabled",
  );
  const stagedSchedule = (
    await (await page.request.get("/api/settings/scheduling")).json()
  ).find((job: any) => job.key === "metadata");
  expect(!!stagedSchedule.enabled).toBe(!stored.enabled);
  expect(stagedSchedule.schedule).toBe(stored.schedule);
  await expect(
    page.getByRole("button", { name: "Save changes", exact: true }),
  ).toBeVisible();
  await expect(editor.getByLabel("Cron expression")).toHaveValue("20 * * * *");

  const fieldsBox = await editor.locator(".schedule-fields").boundingBox();
  const previewBox = await editor.locator(".schedule-preview").boundingBox();
  expect(fieldsBox).not.toBeNull();
  expect(previewBox).not.toBeNull();
  expect(previewBox!.x).toBeGreaterThan(fieldsBox!.x + fieldsBox!.width);
  expect(Math.abs(previewBox!.y - fieldsBox!.y)).toBeLessThan(8);
  const desktopContentWidth = fieldsBox!.width + previewBox!.width;
  expect(previewBox!.width / desktopContentWidth).toBeGreaterThan(0.32);
  expect(previewBox!.width / desktopContentWidth).toBeLessThan(0.38);
  const previewPanel = editor.locator(".schedule-preview");
  await expect(previewPanel.getByText("Cron expression", { exact: true })).toHaveCount(0);
  await expect(previewPanel.getByText("Timezone", { exact: true })).toHaveCount(0);
  await expect(previewPanel).toContainText("Description");
  await expect(previewPanel.getByText("Next 3 times", { exact: true })).toBeVisible();
  await expect(previewPanel).not.toContainText("UTC");
  const previewResponse = await page.request.post("/api/settings/scheduling/preview", {
    headers,
    data: { schedule: "20 * * * *" },
  });
  const previewData = await previewResponse.json();
  const expectedFirstRun = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/New_York",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(previewData.next_runs[0] * 1000));
  await expect(previewPanel.locator("li").first()).toHaveText(expectedFirstRun);

  await page.setViewportSize({ width: 1000, height: 1000 });
  const stackedFieldsBox = await editor.locator(".schedule-fields").boundingBox();
  const stackedPreviewBox = await editor.locator(".schedule-preview").boundingBox();
  expect(stackedFieldsBox).not.toBeNull();
  expect(stackedPreviewBox).not.toBeNull();
  expect(stackedPreviewBox!.y).toBeGreaterThan(stackedFieldsBox!.y + stackedFieldsBox!.height);
  await page.setViewportSize({ width: 1440, height: 1000 });

  await page
    .locator(".unsaved-changes-bar.has-unsaved-changes")
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(page.locator(".has-unsaved-changes")).toHaveCount(0);
  await page.reload();
  await editor.getByRole("button", { name: "Edit schedule" }).click();
  await expect(editor.getByLabel("Cron expression")).toHaveValue("20 * * * *");
  await expect(editor.getByLabel("Run Metadata sync automatically")).toBeChecked({
    checked: !Boolean(stored.enabled),
  });
  await page.screenshot({
    path: "../docs/screenshots/compact-schedules.png",
    fullPage: true,
  });
  await page.request.patch("/api/preferences", {
    headers,
    data: { timezone: "UTC", time_format: "24h" },
  });

  await page.goto("/account/notifications");
  await expect(
    page.getByRole("checkbox", { name: /Successful backups/ }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: /New episode releases/ }),
  ).toBeChecked();
  await page
    .getByRole("checkbox", { name: /Successful backups/ })
    .setChecked(true);
  await expect(page.getByRole("button", { name: "Save changes", exact: true })).toBeVisible();
  await page
    .getByRole("checkbox", { name: /Successful backups/ })
    .setChecked(false);
  await expect(page.getByRole("button", { name: "Save changes", exact: true })).toHaveCount(0);
  await page
    .getByRole("checkbox", { name: /Successful backups/ })
    .setChecked(true);
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/bootstrap")).json()).preferences
          .bell_categories,
    )
    .toContain("backup_successes");

  await page.goto("/settings/maintenance/backups");
  await expect(
    page.getByRole("link", { name: "Backups", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Effective configuration", { exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Automatic backups to keep").fill("3");
  await page
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Backup settings saved");
  await page.reload();
  await expect(page.getByLabel("Automatic backups to keep")).toHaveValue("3");
  await page
    .getByRole("button", { name: "Create manual backup", exact: true })
    .click();
  const manualBackup = page.locator(".backup-row").filter({ hasText: "Manual" }).first();
  await expect(manualBackup).toBeVisible({ timeout: 15_000 });
  const backupDelete = manualBackup.getByRole("button", {
    name: "Delete",
    exact: true,
  });
  await expect(backupDelete).toHaveClass(/button/);
  await expect(backupDelete).toHaveClass(/danger/);
  const originalTheme = await page.locator("html").getAttribute("data-theme");
  for (const theme of ["dark", "light"]) {
    await page.locator("html").evaluate((element, value) => {
      element.setAttribute("data-theme", value as string);
    }, theme);
    await backupDelete.hover();
    const hoverStyle = await backupDelete.evaluate((element) => {
      const style = getComputedStyle(element);
      return { background: style.backgroundColor, color: style.color };
    });
    expect(hoverStyle.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(hoverStyle.background).not.toBe(hoverStyle.color);
  }
  await page.locator("html").evaluate((element, value) => {
    if (value) element.setAttribute("data-theme", value as string);
    else element.removeAttribute("data-theme");
  }, originalTheme);
  const download = manualBackup.getByRole("link", { name: "Download", exact: true });
  await expect(download).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await download.click();
  const archive = await downloaded;
  expect(archive.suggestedFilename()).toMatch(/\.zip$/);
  expect(await archive.failure()).toBeNull();
  await page.screenshot({
    path: "../docs/screenshots/backup-settings.png",
    fullPage: true,
  });

  await page.goto("/settings/operations/jobs");
  const backupJob = page
    .locator(".job-card")
    .filter({ has: page.getByRole("heading", { name: "Automatic backup", exact: true }) });
  await expect(backupJob).toContainText("Creates and verifies a local backup of Tally data and settings.");
  await expect(backupJob.getByText(/Schedule ·/)).toHaveCount(0);
  await backupJob.getByRole("button", { name: "Run now", exact: true }).click();
  await expect
    .poll(async () => {
      const data = await (await page.request.get("/api/backups")).json();
      return data.records.some((record: any) => record.kind === "auto");
    }, { timeout: 15_000 })
    .toBe(true);
  await page.goto("/settings/maintenance/backups");
  await expect(page.locator(".backup-row").filter({ hasText: "Automatic" }).first()).toBeVisible();

  const bell = page.getByRole("button", { name: /^Notifications/ });
  await expect(bell).toHaveAccessibleName(/unread/);
  await bell.click();
  const inbox = page.getByRole("region", {
    name: "Notifications",
    exact: true,
  });
  await expect(inbox).toBeVisible();
  await expect(inbox).toContainText("Completed backup job");
  await expect
    .poll(
      async () => (await (await page.request.get("/api/inbox")).json()).unread,
    )
    .toBe(0);
  const backupMessages = inbox
    .locator(".inbox-entry p")
    .filter({ hasText: "Completed backup job" });
  const backupMessageCount = await backupMessages.count();
  expect(backupMessageCount).toBeGreaterThanOrEqual(2);
  for (let remaining = backupMessageCount - 1; remaining >= 0; remaining--) {
    await inbox
      .getByRole("button", {
        name: "Dismiss Completed backup job",
        exact: true,
      })
      .first()
      .click();
    await expect(backupMessages).toHaveCount(remaining);
  }
  await page.reload();
  await bell.click();
  await expect(backupMessages).toHaveCount(0);
  await page.screenshot({
    path: "../docs/screenshots/notification-inbox.png",
    fullPage: true,
  });
  await expect(inbox).toContainText("You're all caught up.");
  await inbox.getByRole("link", { name: "View all logs" }).click();
  await expect(page).toHaveURL(/\/settings\/operations\/logs$/);
  await page
    .getByRole("textbox", { name: "Search logs" })
    .fill("metadata schedule");
  await expect(page.locator(".activity-list")).toContainText("20 * * * *");
});

test("calendar combines season releases, groups horizon dates, and expands every show", async ({
  page,
}) => {
  await page.request.patch("/api/preferences", {
    headers,
    data: { calendar_view: "month", timezone: "UTC" },
  });
  const day = new Date().toISOString().slice(0, 10);
  const episode = (show: number, number: number, total: number) => ({
    id: `${show}-${number}`,
    show_id: `group-${show}`,
    show_name: `Release show ${show}`,
    show_image: "",
    name: `Episode ${number}`,
    season: 2,
    number,
    season_episode_count: total,
    type: "regular",
    airdate: day,
    airstamp: day + "T20:00:00Z",
    runtime: 45,
    watched: 0,
    downloaded: 0,
  });
  let episodes = [
    ...Array.from({ length: 8 }, (_, i) => episode(1, i + 1, 8)),
    episode(2, 1, 10),
    episode(2, 2, 10),
    ...Array.from({ length: 4 }, (_, i) => episode(i + 3, 1, 10)),
  ];
  await page.route("**/api/calendar?*", (route) =>
    route.fulfill({ json: episodes }),
  );
  await page.goto("/calendar");
  await expect(page.getByText("shows in your orbit", { exact: true })).toHaveCount(0);
  await expect(page.getByText("episodes this view", { exact: true })).toHaveCount(0);
  await expect(page.getByText("already caught up", { exact: true })).toHaveCount(0);
  const today = page.locator(".today-cell");
  await expect(today.locator(".calendar-episode")).toHaveCount(3);
  await expect(today.locator(".calendar-episode").first()).toContainText(
    "Season 2 · Full season",
  );
  await expect(today.locator(".calendar-episode").nth(1)).toContainText(
    "S02E01, S02E02",
  );
  await today.locator(".calendar-episode").first().click();
  await expect(page.getByRole("dialog")).toContainText(
    "Season 2 · Full season",
  );
  await expect(page.getByRole("dialog").locator(".episode-row")).toHaveCount(8);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await today.getByRole("button", { name: /more$/ }).click();
  const dayDialog = page.locator(".day-releases");
  await expect(dayDialog.locator(".upcoming-card")).toHaveCount(6);
  await expect(today.locator(".calendar-episode")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(dayDialog).toHaveCount(0);
  await expect(today.locator(".more-episodes")).toBeFocused();
  await expect(page.locator(".horizon-day")).toHaveCount(1);
  await expect(page.locator(".upcoming-card")).toHaveCount(6);
  await expect(page.locator(".horizon-day h4")).toContainText("14 episodes");
  const season = page.locator(".upcoming-card").first();
  await expect(season).toContainText("8 episodes");
  await season.click();
  await expect(page.getByRole("dialog").locator(".episode-row")).toHaveCount(8);
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await expect(page.getByText("NEXT UP", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "On the horizon", exact: true }),
  ).toHaveCSS("font-size", "15px");
  const horizonLabel = page.locator(".calendar-rail .horizon-day .tiny-label").first();
  await expect(horizonLabel).toHaveCSS("font-size", "11px");
  await expect(page.locator(".horizon-section .upcoming-card strong").first()).toHaveCSS(
    "font-size",
    "13px",
  );
  await expect(page.locator(".horizon-section .upcoming-card small").first()).toHaveCSS(
    "font-size",
    "11px",
  );
  const horizonScroll = page.locator(".horizon-scroll");
  // Closing the dialog returns focus to the rail, which also reveals the thumb.
  await expect(season).toBeFocused();
  await today.locator(".more-episodes").focus();
  await page.mouse.move(0, 0);
  const idleScrollbarColor = "rgba(0, 0, 0, 0) rgba(0, 0, 0, 0)";
  await expect(horizonScroll).toHaveCSS("scrollbar-color", idleScrollbarColor);
  const scrollbarTransition = await horizonScroll.evaluate(
    (element) => getComputedStyle(element).transitionProperty,
  );
  expect(scrollbarTransition).toContain("--horizon-scrollbar-thumb");
  await page.locator(".horizon-section").hover();
  await expect
    .poll(() =>
      horizonScroll.evaluate((element) => getComputedStyle(element).scrollbarColor),
    )
    .not.toBe(idleScrollbarColor);
  await page.screenshot({
    path: "../docs/screenshots/calendar-grouped-releases.png",
    fullPage: true,
  });
  episodes = Array.from({ length: 1005 }, (_, i) => episode(i + 10, 1, 10));
  await page.reload();
  const calendarBox = await page.locator(".calendar-section").boundingBox();
  const railBox = await page.locator(".calendar-rail").boundingBox();
  expect(calendarBox).not.toBeNull();
  expect(railBox).not.toBeNull();
  expect(railBox!.height).toBeLessThanOrEqual(calendarBox!.height + 2);
  const horizonOverflow = await page.locator(".horizon-scroll").evaluate(
    (element) => element.scrollHeight > element.clientHeight,
  );
  expect(horizonOverflow).toBe(true);

  // Cached calendar data is available immediately on SPA navigation. The rail
  // must not stretch the grid before the calendar section is measured.
  await page.locator('#main-navigation a[href="/shows"]').click();
  await expect(page).toHaveURL(/\/shows$/);
  await page.locator('#main-navigation a[href="/calendar"]').click();
  await expect(page).toHaveURL(/\/calendar$/);
  const navigatedCalendarBox = await page.locator(".calendar-section").boundingBox();
  const navigatedRailBox = await page.locator(".calendar-rail").boundingBox();
  expect(navigatedCalendarBox).not.toBeNull();
  expect(navigatedRailBox).not.toBeNull();
  expect(navigatedRailBox!.height).toBeLessThanOrEqual(
    navigatedCalendarBox!.height + 2,
  );
  const navigatedHorizonOverflow = await page.locator(".horizon-scroll").evaluate(
    (element) => element.scrollHeight > element.clientHeight,
  );
  expect(navigatedHorizonOverflow).toBe(true);

  await page.locator(".today-cell").getByRole("button", { name: /more$/ }).click();
  await expect(dayDialog.locator(".upcoming-card")).toHaveCount(1005);
});

test("logs refresh in place without replacing an active filter", async ({ page }) => {
  await page.goto("/settings/operations/logs");
  const search = page.getByRole("textbox", { name: "Search logs" });
  await search.fill("updated backups settings");
  const saved = await (await page.request.get("/api/settings/backups")).json();
  await page.request.put("/api/settings/backups", {
    headers,
    data: {
      data: { keep: saved.data.keep === 1 ? 2 : 1 },
      revision: saved.revision,
    },
  });
  await expect(page.locator(".activity-list")).toContainText(
    "Updated backups settings",
    { timeout: 7000 },
  );
  await expect(search).toHaveValue("updated backups settings");
});
