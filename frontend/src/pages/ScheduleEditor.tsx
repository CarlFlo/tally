import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { api, useApp } from "../lib";
import { commonSchedules, jobName, scheduleDescription } from "../schedules";
import { useDebouncedValue } from "../useDebouncedValue";
import { SchedulePreview, type Preview } from "./SchedulePreview";
import { queryKeys } from "../queryKeys";

export type Schedule = {
  key: string;
  schedule: string;
  enabled: number | boolean;
  revision: number;
  paused: number;
  failures: number;
  preview?: Preview;
  next_run: number;
  last_status: string;
  successes_7d: number;
  failures_7d: number;
};

export function ScheduleEditor({ job, spec, disabled, onChange }: {
  job: Schedule;
  spec: string;
  disabled: boolean;
  onChange: (spec: string) => void;
}) {
  const { t } = useTranslation();
  const { boot } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const previewSpec = useDebouncedValue(spec, 350);
  const saved = spec === job.schedule ? job.preview : undefined;
  const settled = previewSpec === spec;
  const preview = useQuery<Preview>({
    queryKey: queryKeys.schedulePreview(previewSpec),
    queryFn: ({ signal }) =>
      api("/settings/scheduling/preview", "POST", { schedule: previewSpec }, signal),
    enabled: !saved && settled && !!previewSpec.trim(),
    retry: false,
    staleTime: 10_000,
  });
  const result = saved ?? (settled ? preview.data : undefined);
  const presets = commonSchedules[job.key] || [];
  const selectedPreset = presets.find(([, value]) => value === spec)?.[1] || "custom";
  return (
    <form className="schedule-editor" autoComplete="off" onSubmit={event => event.preventDefault()}>
      <fieldset disabled={disabled} className="schedule-editor-body">
        <div className="schedule-fields">
          <label>
            {t("schedule.common")}
            <select value={selectedPreset} aria-label={t("schedule.commonFor", { name: jobName(job.key) })}
              onChange={event => {
                if (event.target.value === "custom") {
                  input.current?.select();
                } else {
                  onChange(event.target.value);
                }
              }}>
              <option value="custom">{t("schedule.custom")}</option>
              {presets.map(([label, value]) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
          </label>
          <label>
            {t("schedule.expression")}
            <input ref={input} name={`cron-${job.key}`} value={spec} required maxLength={100}
              spellCheck={false} autoComplete="off" data-1p-ignore="true" data-lpignore="true"
              data-bwignore="true" data-protonpass-ignore="true" data-form-type="other"
              onChange={event => onChange(event.target.value)} />
            <small>{t("schedule.fields")}</small>
          </label>
        </div>
        <SchedulePreview
          preview={result && { ...result, description: scheduleDescription(job.key, spec, result.description) }}
          loading={!saved && (!settled || preview.isFetching)}
          error={!saved && settled ? preview.error ?? undefined : undefined}
          timeFormat={boot.preferences.time_format}
        />
      </fieldset>
    </form>
  );
}
