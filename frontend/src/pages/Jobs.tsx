import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Activity, X } from "lucide-react";
import { api, Busy, dateLabel, Empty, ErrorState, useApp } from "../lib";
import { jobName } from "../schedules";
import { queryKeys } from "../queryKeys";
import { invalidateResources } from "../queryInvalidation";
import { JobSchedules } from "./JobSchedules";

export function JobsPage() {
  const { t } = useTranslation();
  const { boot, notify } = useApp();
  const cache = useQueryClient();
  const prefs = boot.preferences;
  const kind = prefs.job_type_filter || "all",
    status = prefs.job_status_filter || "all",
    statusNot = !!prefs.job_status_filter_not;
  const jobs = useQuery<any>({
    queryKey: queryKeys.jobs(kind, status, statusNot),
    queryFn: ({ signal }) =>
      api(
        `/jobs?kind=${kind}&status=${status}&status_not=${statusNot ? "1" : "0"}`,
        "GET",
        undefined,
        signal,
      ),
    placeholderData: keepPreviousData,
  });
  async function preference(key: string, value: string | boolean) {
    try {
      await api("/preferences", "PATCH", { [key]: value });
      await invalidateResources(cache, ["bootstrap"]);
    } catch (e) {
      notify((e as Error).message, true);
    }
  }
  const preview = prefs.debug_mode
    ? prefs.debug_job_state || "normal"
    : "normal";
  return (
    <>
      {jobs.error && <ErrorState error={jobs.error} retry={() => jobs.refetch()} />}
      {prefs.debug_mode && (
        <div className="panel debug-panel">
          <strong>{t("jobs.appearancePreview")}</strong>
          <span className="muted small-text">{t("jobs.previewHelp")}</span>
          <div className="debug-actions">
            {["failed", "paused", "disabled", "normal"].map((state) => (
              <button
                key={state}
                className={
                  "button small " + (preview === state ? "active" : "")
                }
                onClick={() => preference("debug_job_state", state)}
              >
                {state === "normal" ? t("jobs.resetPreview") : t("jobs.previewState", { state })}
              </button>
            ))}
          </div>
        </div>
      )}
      {jobs.isPending && <Busy />}
      {jobs.data && <JobSchedules schedules={jobs.data.schedules} preview={preview} />}
      <div className="section-heading run-heading">
        <h3>{t("jobs.history")}</h3>
        <div className="history-filters" aria-label={t("jobs.history")}>
          <select
            aria-label={t("jobs.filterJob")}
            value={kind}
            onChange={(e) => preference("job_type_filter", e.target.value)}
          >
            <option value="all">{t("jobs.all")}</option>
            <option value="metadata">{t("jobs.metadata")}</option>
            <option value="torrent_automation">
              {t("jobs.torrentAutomation", { defaultValue: "Torrent automation" })}
            </option>
            <option value="backup">{t("jobs.backup")}</option>
            <option value="maintenance">{t("jobs.maintenance")}</option>
          </select>
          <div className="history-result-filter" role="group" aria-label={t("jobs.filterResult")}>
            <select
              aria-label={t("jobs.filterResult")}
              value={status}
              onChange={(e) => preference("job_status_filter", e.target.value)}
            >
              {[
                "all",
                "success",
                "failed",
                "running",
                "cancelled",
                "interrupted",
              ].map((value) => (
                <option key={value} value={value}>
                  {value === "all"
                    ? t("jobs.allResults")
                    : t(`jobs.${value}`)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={"filter-not-toggle" + (statusNot ? " active" : "")}
              aria-label={t("jobs.filterResultNot")}
              aria-pressed={statusNot}
              disabled={status === "all"}
              onClick={() => preference("job_status_filter_not", !statusNot)}
            >
              {t("jobs.not")}
            </button>
          </div>
        </div>
      </div>
      <p className="muted small-text">{t("jobs.latest")}</p>
      <div className="panel table-scroll jobs-history-scroll">
        {jobs.data?.runs.length ? (
          <table>
            <thead>
              <tr>
                <th>{t("jobs.jobTrigger")}</th>
                <th>{t("jobs.started")}</th>
                <th>{t("jobs.duration")}</th>
                <th>{t("jobs.processed")}</th>
                <th>{t("jobs.apiCache")}</th>
                <th>{t("jobs.changes")}</th>
                <th>{t("common.result")}</th>
              </tr>
            </thead>
            <tbody>
              {jobs.data.runs.map((run: any) => (
                <tr key={run.id}>
                  <td>
                    <strong>
                      {run.show_name || (run.trigger === "manual_backup" ? t("jobs.backup") : jobName(run.job_key.split(":")[0]))}
                    </strong>
                    <small>{run.trigger === "scheduled_refresh"
                      ? t("jobs.scheduledRun")
                      : ["manual_refresh", "manual_backup", "manual"].includes(run.trigger)
                        ? t("jobs.manual") : run.trigger.replaceAll("_", " ")}</small>
                    {run.error && (
                      <span className="table-error">{run.error}</span>
                    )}
                  </td>
                  <td>{dateLabel(run.started_at)}</td>
                  <td>
                    {run.status === "running" ? (
                      <Busy />
                    ) : (
                      `${(run.duration_ms / 1000).toFixed(1)}s`
                    )}
                  </td>
                  <td>
                    {run.candidates ? `${run.processed}/${run.candidates}` : run.processed}
                    <small>
                      {t("jobs.skippedAttempt", {
                        skipped: run.skipped,
                        attempt: run.attempt,
                      })}
                    </small>
                  </td>
                  <td>
                    {run.api_calls} / {run.cache_hits}
                  </td>
                  <td>{run.changes}</td>
                  <td>
                    <span className={"badge " + run.status}>{t(`jobs.${run.status}`)}</span>
                    {run.status === "running" && (
                      <button
                        className="icon-button"
                        aria-label={t("jobs.cancel")}
                        onClick={async () => {
                          try {
                            await api("/jobs/runs/" + run.id, "DELETE");
                            notify(t("jobs.cancelRequested"));
                            await invalidateResources(cache, ["jobs"]);
                          } catch (e) {
                            notify((e as Error).message, true);
                          }
                        }}
                      >
                        <X size={15} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty icon={<Activity size={28} />} title={t("jobs.empty")}>
            {t("jobs.emptyHelp")}
          </Empty>
        )}
      </div>
    </>
  );
}
