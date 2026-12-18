import { useQueryClient } from "@tanstack/react-query";
import { Archive, CalendarClock, ChevronDown, Download, Play, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ExperimentalJobConfirmation } from "../ExperimentalJobConfirmation";
import { api, Busy, dateLabel, ErrorState, useApp } from "../lib";
import { invalidateResources } from "../queryInvalidation";
import { isExperimentalJob, jobDescription, jobName, scheduleDescription } from "../schedules";
import { UnsavedChangesBar, useUnsavedChangesWarning } from "../UnsavedChangesBar";
import { ScheduleEditor, type Schedule } from "./ScheduleEditor";
import "../unsaved-changes.css";

const jobs = [
  { key: "metadata", Icon: RefreshCw, color: "purple" },
  { key: "torrent_automation", Icon: Download, color: "purple" },
  { key: "maintenance", Icon: SlidersHorizontal, color: "amber" },
  { key: "backup", Icon: Archive, color: "mint" },
];

type Draft = { original: Schedule; schedule: string };

export function JobSchedules({ schedules, preview }: { schedules: Schedule[]; preview: string }) {
  const { t } = useTranslation();
  const { notify } = useApp();
  const cache = useQueryClient();
  const [expanded, setExpanded] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<Error>();
  const [confirmation, setConfirmation] = useState<Schedule>();
  const [pendingToggle, setPendingToggle] = useState<{ key: string; enabled: boolean }>();
  const timezone = schedules.find(job => job.preview)?.preview?.timezone;
  useUnsavedChangesWarning(!!draft, busy === "save", t("common.unsavedNavigation"));

  function edit(next?: Draft) {
    setError(undefined);
    setDraft(next && next.schedule !== next.original.schedule
      ? next : undefined);
  }

  async function save(original: Schedule, change: { schedule: string } | { enabled: boolean }) {
    const schedule = "schedule" in change ? change.schedule : original.schedule;
    const toggle = "enabled" in change ? change.enabled : undefined;
    const enabled = toggle ?? !!original.enabled;
    setBusy(toggle === undefined ? "save" : "toggle");
    if (toggle !== undefined) setPendingToggle({ key: original.key, enabled });
    setError(undefined);
    try {
      const saved = await api<{ revision: number }>("/settings/scheduling", "PUT", {
        key: original.key, schedule, enabled, revision: original.revision,
      });
      await invalidateResources(cache, ["jobs", "schedules"]);
      if (toggle === undefined) {
        edit();
      } else if (draft?.original.key === original.key && saved.revision === original.revision + 1) {
        // Only advance the draft past our own write, never a concurrent edit.
        setDraft({ ...draft, original: { ...original, enabled, revision: saved.revision } });
      }
      notify(toggle !== undefined
        ? t(enabled ? "schedule.enabled" : "schedule.disabled", { name: jobName(original.key) })
        : t("schedule.saved"));
    } catch (e) {
      if (toggle === undefined) setError(e as Error);
      else notify((e as Error).message, true);
      await invalidateResources(cache, ["jobs"]);
    } finally {
      setPendingToggle(undefined);
      setBusy("");
    }
  }

  async function action(key: string, resume = false) {
    setBusy(key);
    try {
      await api(`/jobs/${key}${resume ? "/resume" : ""}`, "POST", {});
      notify(resume ? t("jobs.scheduleResumed") : t("jobs.startedNotice"));
      await invalidateResources(cache, ["jobs", "schedules"]);
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      {timezone && <p className="muted small-text">{t("jobs.timezoneHelp", { timezone })}</p>}
      <div className="job-cards">
        {jobs.map(({ key, Icon, color }) => {
          const job = schedules.find(item => item.key === key);
          if (!job) return null;
          const name = jobName(key);
          const editing = draft?.original.key === key;
          const values = editing ? draft : { original: job, schedule: job.schedule };
          const open = expanded === key;
          const simulated = key === "metadata" && preview !== "normal" && !editing;
          const enabled = simulated ? preview !== "disabled" :
            pendingToggle?.key === key ? pendingToggle.enabled : !!job.enabled;
          const paused = simulated ? preview === "paused" : !!job.paused;
          const failed = simulated ? preview === "failed" : job.last_status === "failed";
          const locked = !!busy || simulated || (!!draft && !editing);
          return (
            <section key={key} aria-labelledby={`job-${key}`}
              className={`panel job-card${enabled ? "" : " is-disabled"}${paused || failed ? " has-failed" : ""}`}>
              <div className="job-summary">
                <span className={`metric-icon ${color}`}><Icon size={20} /></span>
                <div className="job-purpose">
                  <h3 id={`job-${key}`}>{name}</h3>
                  <p>{jobDescription(key)}</p>
                </div>
                <div className="job-timing">
                  <span title={values.schedule}>
                    <CalendarClock size={15} />
                    {scheduleDescription(key, values.schedule,
                      values.schedule === job.schedule ? job.preview?.description : t("schedule.custom"))}
                  </span>
                  <small>{editing ? t("common.unsavedChanges") : (
                    <>{t("jobs.nextRun")} · {!enabled ? t("jobs.turnedOff")
                      : paused ? t("jobs.paused") : dateLabel(job.next_run)}</>
                  )}</small>
                </div>
                <label className={`job-schedule-toggle${enabled ? " is-scheduled" : ""}`}>
                  <input type="checkbox" checked={enabled} disabled={!!busy || simulated}
                    aria-label={t("jobs.toggleSchedule", { name })}
                    onChange={event => {
                      const checked = event.target.checked;
                      if (checked && isExperimentalJob(key)) {
                        setConfirmation(values.original);
                      } else {
                        void save(values.original, { enabled: checked });
                      }
                    }} />
                  <span>{enabled ? t("jobs.scheduled") : t("jobs.off")}</span>
                </label>
              </div>
              {paused && <p className="job-pause-notice">
                {t("jobs.pausedFailures", { count: simulated ? 3 : job.failures })}
              </p>}
              <div className="job-actions">
                <small>{t("jobs.last7", { successes: job.successes_7d, failures: job.failures_7d })}</small>
                <button className="button small" disabled={!!busy || editing || simulated || job.last_status === "running"}
                  onClick={() => action(key)}>
                  {busy === key ? <Busy /> : <Play size={14} />}
                  {job.paused ? t("jobs.retryNow") : t("jobs.runNow")}
                </button>
                {!!job.paused && <button className="button small" disabled={!!busy || editing || simulated}
                  onClick={() => action(key, true)}>{t("jobs.resumeSchedule")}</button>}
                <button className="button small" aria-expanded={open} disabled={locked}
                  onClick={() => setExpanded(open ? "" : key)}>
                  {t("jobs.editSchedule")}<ChevronDown size={15} />
                </button>
              </div>
              {open && <ScheduleEditor job={job} spec={values.schedule} disabled={locked}
                onChange={schedule => edit({ ...values, schedule })} />}
              {editing && error && <ErrorState error={error} />}
            </section>
          );
        })}
      </div>
      {confirmation && <ExperimentalJobConfirmation
        jobKey={confirmation.key}
        onClose={() => setConfirmation(undefined)}
        onConfirm={() => save(confirmation, { enabled: true })}
      />}
      <UnsavedChangesBar
        hasChanges={!!draft}
        busy={!!busy}
        onRevert={() => edit()}
        onSave={() => draft && void save(draft.original, { schedule: draft.schedule })}
        statusLabel={t("common.unsavedChanges")}
        revertLabel={t("common.revertChanges")}
        saveLabel={t("common.saveChanges")}
      />
    </>
  );
}
