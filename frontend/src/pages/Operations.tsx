import { SchedulingBackupsSettings } from "./BackupSettings";
import { BellNotificationSettings } from "./BellNotificationSettings";
import { DangerZone } from "./DangerZone";
import { DebugSettings } from "./DeploymentSettings";
import { DownloaderSettings } from "./DownloaderSettings";
import { JackettSettings } from "./JackettSettings";
import { NotificationSettings } from "./NotificationSettings";
import { ProfilePreferences } from "./ProfilePreferences";
import { ProfileSecurity } from "./ProfileSecurity";
import { SettingsNavigation } from "./SettingsNavigation";

export function SettingsPage({
  tab = "schedules",
}: {
  tab?:
    | "personal"
    | "schedules"
    | "backups"
    | "security"
    | "danger"
    | "bell"
    | "notifications"
    | "search"
    | "torrent"
    | "debug";
}) {
  const personal = tab === "personal" || tab === "security" || tab === "danger" || tab === "bell";
  return (
    <div className="page settings-page">
      <SettingsNavigation scope={personal ? "account" : "deployment"} />
      {tab === "torrent" && <DownloaderSettings />}
      {tab === "search" && <JackettSettings />}
      {tab === "notifications" && <NotificationSettings />}
      {tab === "debug" && <DebugSettings />}
      {tab === "bell" && <BellNotificationSettings />}
      {tab === "danger" && <DangerZone />}
      {tab === "personal" && <ProfilePreferences />}
      {tab === "schedules" && <SchedulingBackupsSettings section="schedules" />}
      {tab === "backups" && <SchedulingBackupsSettings section="backups" />}
      {tab === "security" && <ProfileSecurity />}
    </div>
  );
}
