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

const panels = {
  personal: <ProfilePreferences />,
  interface: <ProfileInterface />,
  bell: <BellNotificationSettings />,
  security: <ProfileSecurity />,
  danger: <DangerZone />,
  schedules: <SchedulingBackupsSettings section="schedules" />,
  backups: <SchedulingBackupsSettings section="backups" />,
  torrent: <DownloaderSettings />,
  search: <JackettSettings />,
  artwork: (
    <div className="settings-card-list">
      <ArtworkSettings />
      <ArtworkCache />
    </div>
  ),
  notifications: <NotificationSettings />,
  debug: <DebugSettings />,
};

export default function SettingsPage({ tab }: { tab: keyof typeof panels }) {
  return panels[tab];
}
