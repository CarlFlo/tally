import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Activity, Database, Globe, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { displayLocale } from "../dateFormatting";
import { api, Busy, dateLabel, Empty, ErrorState, useApp } from "../lib";
import { queryKeys } from "../queryKeys";
import { useProfilePreference } from "../useProfilePreference";
import { LiveValue } from "./LiveValue";
import { providerName, RecentRequests, type ProviderRequest } from "./RecentRequests";

type ProviderSummary = {
  provider: string;
  requests: number;
  successes: number;
  failures: number;
  retries: number;
  rate_limited: number;
  cache_hits: number;
  conditional_hits: number;
  avoided: number;
  average_latency: number;
};

type Statistics = {
  through_day: string;
  summary: ProviderSummary[];
  daily: { day: string; requests: number; avoided: number }[];
  states: {
    provider: string;
    state: "healthy" | "degraded" | "open" | "half-open";
    blocked_until: number;
  }[];
  requests: ProviderRequest[];
  next_scans: { id: string; name: string; next_check_at: number }[];
};

function activityDays(data: Statistics) {
  const daily = new Map(data.daily.map((day) => [day.day, day]));
  const end = Date.parse(data.through_day || new Date().toISOString().slice(0, 10));
  return Array.from({ length: 30 }, (_, index) => {
    const day = new Date(end - (29 - index) * 86_400_000).toISOString().slice(0, 10);
    return daily.get(day) ?? { day, requests: 0, avoided: 0 };
  });
}

export function StatisticsPage() {
  const { t, i18n } = useTranslation();
  const { boot } = useApp();
  const save = useProfilePreference({ showConfirmation: false });
  const requestLimit = boot.preferences.request_limit || 20,
    scanLimit = boot.preferences.scan_limit || 20;
  const path = `/statistics?request_limit=${requestLimit}&scan_limit=${scanLimit}`;
  const stats = useQuery({
    queryKey: queryKeys.local("statistics", path),
    queryFn: ({ signal }) => api<Statistics>(path, "GET", undefined, signal),
    placeholderData: keepPreviousData,
  });
  function limitControl(
    key: "request_limit" | "scan_limit",
    label: string,
    value: number,
  ) {
    return (
      <label className="row-limit">
        {t("statistics.show")}{" "}
        <select
          aria-label={label}
          value={value}
          onChange={(e) => save({ [key]: Number(e.target.value) })}
        >
          {[20, 50, 100].map((n) => (
            <option value={n} key={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    );
  }

  const { data } = stats;
  const error = stats.error && <ErrorState error={stats.error} retry={() => void stats.refetch()} />;
  if (!data) return error || <Busy />;

  const totals = { requests: 0, avoided: 0, cacheHits: 0, failures: 0 };
  for (const provider of data.summary) {
    totals.requests += provider.requests;
    totals.avoided += provider.avoided;
    totals.cacheHits += provider.cache_hits + provider.conditional_hits;
    totals.failures += provider.failures;
  }
  const days = activityDays(data);
  const max = Math.max(1, ...days.map((d) => d.requests + d.avoided));
  return (
    <>
      {error}
      <div className="stats-grid">
        {[
          {
            label: t("statistics.providerRequests"),
            value: totals.requests,
            icon: <Globe size={21} />,
            cls: "purple",
          },
          {
            label: t("statistics.callsAvoided"),
            value: totals.avoided,
            icon: <ShieldCheck size={21} />,
            cls: "mint",
          },
          {
            label: t("statistics.cacheHits"),
            value: totals.cacheHits,
            icon: <Database size={21} />,
            cls: "amber",
          },
          {
            label: t("statistics.failedRequests"),
            value: totals.failures,
            icon: <Activity size={21} />,
            cls: "rose",
          },
        ].map((m) => (
          <div className="panel stat-card" key={m.label}>
            <span className={"metric-icon " + m.cls}>{m.icon}</span>
            <strong><LiveValue>{m.value.toLocaleString(displayLocale(i18n.resolvedLanguage))}</LiveValue></strong>
            <span>{m.label}</span>
            <small>{t("statistics.last30")}</small>
          </div>
        ))}
      </div>
      <section className="panel chart-panel">
        <div className="section-heading">
          <h3>{t("statistics.requestActivity")}</h3>
          <div className="legend">
            <span>
              <i className="legend-dot purple" />
              {t("statistics.requests")}
            </span>
            <span>
              <i className="legend-dot mint" />
              {t("statistics.avoided")}
            </span>
          </div>
        </div>
        <div
          className="bar-chart"
          role="img"
          aria-label={t("statistics.chartSummary", { requests: totals.requests, avoided: totals.avoided })}
        >
          {days.map((d) => (
            <div
              key={d.day}
              title={t("statistics.chartPoint", { day: d.day, requests: d.requests, avoided: d.avoided })}
            >
              <i
                className="chart-avoided"
                style={{ height: `${(d.avoided / max) * 100}%` }}
              />
              <i
                className="chart-requests"
                style={{ height: `${(d.requests / max) * 100}%` }}
              />
            </div>
          ))}
        </div>
        <div className="chart-axis">
          <span>{days[0].day}</span>
          <span>{t("statistics.today")}</span>
        </div>
      </section>
      <div className="section-heading run-heading">
        <h3>{t("statistics.providers")}</h3>
        <span className="muted small-text">{t("statistics.shared")}</span>
      </div>
      <div className="panel table-scroll">
        {data.summary.length ? (
          <table>
            <thead>
              <tr>
                <th>{t("statistics.provider")}</th>
                <th>{t("common.status")}</th>
                <th>{t("statistics.successFailed")}</th>
                <th>{t("statistics.retries429")}</th>
                <th>{t("statistics.notModified")}</th>
                <th>{t("statistics.avgLatency")}</th>
                <th>{t("statistics.backoff")}</th>
              </tr>
            </thead>
            <tbody>
              {data.summary.map((p) => {
                const state = data.states.find((s) => s.provider === p.provider);
                const paused = (state?.blocked_until ?? 0) > Date.now() / 1000;
                const status = paused ? "paused" : state?.state || "healthy";
                return (
                  <tr key={p.provider}>
                    <td>
                      <strong>{providerName(p.provider, t)}</strong>
                    </td>
                    <td>
                      <span className={"badge " + (paused ? "pending" : status)}>
                        {t(`statistics.states.${status}`)}
                      </span>
                    </td>
                    <td>
                      <LiveValue>{p.successes}</LiveValue> / <LiveValue>{p.failures}</LiveValue>
                    </td>
                    <td>
                      <LiveValue>{p.retries}</LiveValue> / <LiveValue>{p.rate_limited}</LiveValue>
                    </td>
                    <td><LiveValue>{p.conditional_hits}</LiveValue></td>
                    <td><LiveValue>{p.requests ? t("statistics.duration", { ms: p.average_latency }) : t("statistics.noCalls")}</LiveValue></td>
                    <td>
                      {paused && state
                        ? dateLabel(state.blocked_until)
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty title={t("statistics.quietTitle")}>
            {t("statistics.quietHelp")}
          </Empty>
        )}
      </div>
      <div className="section-heading run-heading">
        <h3>{t("statistics.recent")}</h3>
        {limitControl("request_limit", t("statistics.recentRows"), requestLimit)}
      </div>
      <RecentRequests requests={data.requests} />
      <section className="panel next-scans">
        <div className="section-heading">
          <h3>{t("statistics.nextChecks")}</h3>
          {limitControl("scan_limit", t("statistics.nextRows"), scanLimit)}
        </div>
        {!data.next_scans.length && <p className="muted">{t("statistics.noChecks")}</p>}
        {data.next_scans.map((s) => (
          <div className="setting-row" key={s.id}>
            <span>{s.name}</span>
            <span className="muted"><LiveValue>{dateLabel(s.next_check_at)}</LiveValue></span>
          </div>
        ))}
      </section>
    </>
  );
}
