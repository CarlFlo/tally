import { ErrorState, useLocal } from "../lib";
import { useTranslation } from "react-i18next";
import { BackupArchives } from "./BackupArchives";
import { BackupRetention } from "./BackupRetention";

export function BackupSettings() {
  const { t } = useTranslation();
  const settings = useLocal<any>("editable-settings", "/settings/backups");
  return (
    <div className="scheduling-backups settings-card-list">
      <p className="muted small-text">{t("backups.scheduleHelp")}</p>
      {settings.error && <ErrorState error={settings.error} retry={() => settings.refetch()} />}
      {settings.data && <BackupRetention saved={settings.data} />}
      <BackupArchives />
    </div>
  );
}
