import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Activity, Database, Globe, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { displayLocale } from "../dateFormatting";
import { api, Busy, dateLabel, Empty, ErrorState, useApp } from "../lib";
import { queryKeys } from "../queryKeys";
import { useProfilePreference } from "../useProfilePreference";
import { LiveValue } from "./LiveValue";
import { HistoryResultFilter } from "./HistoryResultFilter";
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
  const {
    request_provider: savedProvider = "all",
    request_activity: activity = "all",
    request_result: result = "all",
    request_result_not: exclude = false,
  } = boot.preferences;
  const provider = savedProvider.replace(/-images$/, "");
  const filters = new URLSearchParams({
    request_provider: provider,
    request_activity: activity,
    request_result: result,
    request_result_not: exclude ? "1" : "0",
  }).toString();
  const path = `/statistics?${filters}`;
  const stats = useQuery({
    queryKey: queryKeys.local("statistics", path),
    queryFn: ({ signal }) => api<Statistics>(path, "GET", undefined, signal),
    placeholderData: keepPreviousData,
  });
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
      <div className="section-heading run-heading request-heading">
        <h3>{t("statistics.recent")}</h3>
        <div className="history-filters" role="group" aria-label={t("statistics.recent")}>
          <select aria-label={t("statistics.filterProvider")} value={provider}
            onChange={event => save({ request_provider: event.target.value })}>
            <option value="all">{t("statistics.allProviders")}</option>
            {["tvmaze", "tmdb", "fanart", "jackett", "qbittorrent", "webhook"].map(id => (
              <option key={id} value={id}>{providerName(id, t)}</option>
            ))}
          </select>
          <select aria-label={t("statistics.filterActivity")} value={activity}
            onChange={event => save({ request_activity: event.target.value })}>
            {["all", "artwork", "metadata", "discovery", "torrent_search", "downloads", "tests", "notification"].map(id => (
              <option key={id} value={id}>{t(`statistics.activities.${id}`)}</option>
            ))}
          </select>
          <HistoryResultFilter
            label={t("statistics.filterResult")}
            value={result}
            exclude={exclude && result !== "all"}
            onChange={value => save({ request_result: value, request_result_not: value !== "all" && exclude })}
            onExclude={value => save({ request_result_not: value })}
          >
            {["success", "failed", "cached", "local", "paused", "rateLimited", "retry"].map(id => (
              <option key={id} value={id}>{t(`statistics.outcomes.${id}`)}</option>
            ))}
          </HistoryResultFilter>
        </div>
      </div>
      <RecentRequests requests={data.requests} filters={filters} pending={stats.isPlaceholderData}
        filtered={provider !== "all" || activity !== "all" || result !== "all"} />
      <section>
        <div className="section-heading run-heading">
          <h3 id="next-metadata-checks-heading">{t("statistics.nextChecks")}</h3>
        </div>
        {data.next_scans.length ? (
          <div className="panel statistics-list-scroll next-scans" role="region" aria-labelledby="next-metadata-checks-heading" tabIndex={0}>
            {data.next_scans.map((s) => (
              <div key={s.id}>
                <strong>{s.name}</strong>
                <time dateTime={new Date(s.next_check_at * 1000).toISOString()}>
                  <LiveValue>{dateLabel(s.next_check_at)}</LiveValue>
                </time>
              </div>
            ))}
          </div>
        ) : <p className="panel next-scans-empty">{t("statistics.noChecks")}</p>}
      </section>
    </>
  );
}
