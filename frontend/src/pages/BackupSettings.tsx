import { ErrorState, useLocal } from "../lib";
import { useTranslation } from "react-i18next";
import { BackupArchives } from "./BackupArchives";
import { BackupRetention } from "./BackupRetention";
import { ScheduleEditor, type Schedule } from "./ScheduleEditor";

const scheduleOrder = ["metadata", "torrent_automation", "maintenance", "backup"];

export function SchedulingBackupsSettings({ section }: { section: "schedules" | "backups" }) {
  const { t } = useTranslation();
  const settings = useLocal<any>("editable-settings", "/settings/backups", section !== "schedules");
  const deployment = useLocal<any>("settings", "/settings", section !== "backups");
  const schedules = useLocal<Schedule[]>("schedules", "/settings/scheduling", section !== "backups");
  const orderedSchedules = schedules.data?.slice().sort(
    (a, b) => scheduleOrder.indexOf(a.key) - scheduleOrder.indexOf(b.key),
  );
  return (
    <div className="scheduling-backups settings-card-list">
      {section === "schedules" ? (
        <>
          <p className="muted small-text">{t("backups.timezoneHelp", {
            timezone: deployment.data?.timezone || "UTC",
          })}</p>
          {schedules.error && <ErrorState error={schedules.error} retry={() => schedules.refetch()} />}
          {orderedSchedules?.map(job => <ScheduleEditor key={job.key} job={job} />)}
        </>
      ) : (
        <>
          <p className="muted small-text">{t("backups.scheduleHelp")}</p>
          {settings.error && <ErrorState error={settings.error} retry={() => settings.refetch()} />}
          {settings.data && <BackupRetention saved={settings.data} />}
          <BackupArchives />
        </>
      )}
    </div>
  );
}
