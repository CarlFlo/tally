import { useQueryClient } from "@tanstack/react-query";
import { Activity, Database, Globe, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { displayLocale } from "../dateFormatting";
import { api, dateLabel, Empty, ErrorState, useApp, useLocal } from "../lib";
import { PageHeader } from "../PageHeader";
import { invalidateResources } from "../queryInvalidation";

export function StatisticsPage() {
  const { t, i18n } = useTranslation();
  const { boot, notify } = useApp();
  const cache = useQueryClient();
  const requestLimit = boot.preferences.request_limit || 20,
    scanLimit = boot.preferences.scan_limit || 20;
  const stats = useLocal<any>(
    "statistics",
    `/statistics?request_limit=${requestLimit}&scan_limit=${scanLimit}`,
    true,
  );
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
          onChange={async (e) => {
            try {
              await api("/preferences", "PATCH", {
                [key]: Number(e.target.value),
              });
              await invalidateResources(cache, ["bootstrap"]);
            } catch (e) {
              notify((e as Error).message, true);
            }
          }}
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
  const sum = (key: string) =>
    data?.summary.reduce((n: number, p: any) => n + p[key], 0) || 0;
  const days = Array.from({ length: 30 }, (_, i) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 29 + i);
    const key = d.toISOString().slice(0, 10);
    return (
      data?.daily.find((p: any) => p.day === key) || {
        day: key,
        requests: 0,
        avoided: 0,
      }
    );
  });
  const max = Math.max(1, ...days.map((d) => d.requests + d.avoided));
  return (
    <>
      <PageHeader as="h2" title={t("statistics.title")} />
      {stats.error && <ErrorState error={stats.error} />}
      <div className="stats-grid">
        {[
          {
            label: t("statistics.providerRequests"),
            value: sum("requests"),
            icon: <Globe size={21} />,
            cls: "purple",
          },
          {
            label: t("statistics.callsAvoided"),
            value: sum("avoided"),
            icon: <ShieldCheck size={21} />,
            cls: "mint",
          },
          {
            label: t("statistics.cacheHits"),
            value: sum("cache_hits") + sum("conditional_hits"),
            icon: <Database size={21} />,
            cls: "amber",
          },
          {
            label: t("statistics.failedRequests"),
            value: sum("failures"),
            icon: <Activity size={21} />,
            cls: "rose",
          },
        ].map((m) => (
          <div className="panel stat-card" key={m.label}>
            <span className={"metric-icon " + m.cls}>{m.icon}</span>
            <strong>{m.value.toLocaleString(displayLocale(i18n.resolvedLanguage))}</strong>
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
          aria-label={t("statistics.chartSummary", { requests: sum("requests"), avoided: sum("avoided") })}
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
        <h2>{t("statistics.providers")}</h2>
        <span className="muted small-text">{t("statistics.shared")}</span>
      </div>
      <div className="panel table-scroll">
        {data?.summary.length ? (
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
              {data.summary.map((p: any) => {
                const state = data.states.find(
                  (s: any) => s.provider === p.provider,
                );
                return (
                  <tr key={p.provider}>
                    <td>
                      <strong>{p.provider}</strong>
                    </td>
                    <td>
                      <span className={"badge " + (state?.state || "healthy")}>
                        {state?.state || t("statistics.healthy")}
                      </span>
                    </td>
                    <td>
                      {p.successes} / {p.failures}
                    </td>
                    <td>
                      {p.retries} / {p.rate_limited}
                    </td>
                    <td>{p.conditional_hits}</td>
                    <td>{p.average_latency} ms</td>
                    <td>
                      {state?.blocked_until > 0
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
        <h2>{t("statistics.recent")}</h2>
        {limitControl("request_limit", t("statistics.recentRows"), requestLimit)}
      </div>
      <div className="panel table-scroll">
        {data?.requests.length ? (
          <table>
            <thead>
              <tr>
                <th>{t("statistics.provider")}</th>
                <th>{t("statistics.trigger")}</th>
                <th>{t("statistics.entity")}</th>
                <th>{t("statistics.outcome")}</th>
                <th>{t("statistics.http")}</th>
                <th>{t("statistics.latency")}</th>
                <th>{t("common.time")}</th>
              </tr>
            </thead>
            <tbody>
              {data.requests.map((r: any) => (
                <tr key={r.id}>
                  <td>{r.provider}</td>
                  <td>{r.trigger.replaceAll("_", " ")}</td>
                  <td className="mono truncate">{r.entity || "—"}</td>
                  <td>{r.reason}</td>
                  <td>{r.status_code || "—"}</td>
                  <td>{r.duration_ms} ms</td>
                  <td>{dateLabel(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty title={t("statistics.emptyRequests")}>
            {t("statistics.emptyRequestsHelp")}
          </Empty>
        )}
      </div>
      {data && (
        <section className="panel next-scans">
          <div className="section-heading">
            <h3>{t("statistics.nextChecks")}</h3>
            {limitControl("scan_limit", t("statistics.nextRows"), scanLimit)}
          </div>
          {data.next_scans.map((s: any) => (
            <div className="setting-row" key={s.id}>
              <span>{s.name}</span>
              <span className="muted">{dateLabel(s.next_check_at)}</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
