import { ArtworkSettings } from "./ArtworkSettings";
import { ArtworkCache } from "./ArtworkCache";
import { SchedulingBackupsSettings } from "./BackupSettings";
import { BellNotificationSettings } from "./BellNotificationSettings";
import { DangerZone } from "./DangerZone";
import { DebugSettings } from "./DeploymentSettings";
import { DownloaderSettings } from "./DownloaderSettings";
import { JackettSettings } from "./JackettSettings";
import { NotificationSettings } from "./NotificationSettings";
import { ProfileInterface } from "./ProfileInterface";
import { ProfilePreferences } from "./ProfilePreferences";
import { ProfileSecurity } from "./ProfileSecurity";
import { SettingsNavigation } from "./SettingsNavigation";

export function SettingsPage({
  tab = "schedules",
}: {
  tab?:
    | "personal"
    | "interface"
    | "artwork"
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
  const personal = ["personal", "interface", "security", "danger", "bell"].includes(tab);
  return (
    <div className="page settings-page">
      <SettingsNavigation scope={personal ? "account" : "deployment"} />
      <div className="settings-content">
        {tab === "torrent" && <DownloaderSettings />}
        {tab === "artwork" && (
          <div className="settings-columns">
            <ArtworkSettings />
            <ArtworkCache />
          </div>
        )}
        {tab === "search" && <JackettSettings />}
        {tab === "notifications" && <NotificationSettings />}
        {tab === "debug" && <DebugSettings />}
        {tab === "bell" && <BellNotificationSettings />}
        {tab === "danger" && <DangerZone />}
        {tab === "personal" && <ProfilePreferences />}
        {tab === "interface" && <ProfileInterface />}
        {tab === "schedules" && <SchedulingBackupsSettings section="schedules" />}
        {tab === "backups" && <SchedulingBackupsSettings section="backups" />}
        {tab === "security" && <ProfileSecurity />}
      </div>
    </div>
  );
}
