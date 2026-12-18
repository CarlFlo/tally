import type { TFunction } from "i18next";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { displayLocale } from "../dateFormatting";
import { dateLabel, Empty } from "../lib";
import "./recent-requests.css";

export type ProviderRequest = {
  id: number;
  provider: string;
  trigger: string;
  entity: string;
  show_name?: string;
  reason: string;
  status_code: number;
  retry_count: number;
  duration_ms: number;
  created_at: number;
};

export function providerName(provider: string, t: TFunction) {
  switch (provider) {
    case "tvmaze": return "TVmaze";
    case "tvmaze-images": return t("statistics.images");
    case "tmdb": return "TMDB";
    case "fanart": return "Fanart.tv";
    case "tmdb-images": return t("artwork.images", { provider: "TMDB" });
    case "fanart-images": return t("artwork.images", { provider: "Fanart.tv" });
    case "jackett": return "Jackett";
    case "qbittorrent": return "qBittorrent";
    case "webhook": return t("statistics.webhook");
    default: return provider;
  }
}

function activity(row: ProviderRequest, t: TFunction) {
  // Older qBittorrent entries grouped all download operations under torrent_send.
  if (row.trigger === "torrent_send") {
    if (row.provider === "qbittorrent") return t("statistics.actions.download_client");
    if (row.provider === "jackett") return t("statistics.actions.torrent_file");
  }
  return t([`statistics.actions.${row.trigger}`, "statistics.unknownAction"]);
}

function failure(code: number) {
  if (!code) return "offline";
  if (code === 401 || code === 403) return "denied";
  if (code === 404) return "missing";
  if (code === 408 || code === 504) return "timeout";
  if (code === 429) return "rateLimited";
  if (code >= 500) return "serverError";
  if ([301, 302, 303, 307, 308].includes(code)) return "redirect";
  return "failed";
}

function requestOutcome(row: ProviderRequest) {
  switch (row.reason) {
    case "fresh cache": return { label: "cached", local: true, tone: "running" };
    case "conditional cache hit": return { label: "unchanged", tone: "running" };
    case "shared metadata": return { label: "shared", local: true, tone: "running" };
    case "duplicate/coalesced": return { label: "joined", local: true, tone: "running" };
    case "not due": return { label: "early", local: true, tone: "" };
    case "provider backoff": return { label: "paused", local: true, tone: "pending", issue: true };
    case "response error": return { label: "responseError", tone: "failed", issue: true };
    case "request":
      if (row.status_code >= 200 && row.status_code < 300) {
        return { label: "success", tone: "success" };
      }
      return {
        label: failure(row.status_code),
        tone: row.status_code === 429 ? "pending" : "failed",
        issue: true,
      };
    default: return { label: "unknown", tone: "" };
  }
}

export function RecentRequests({ requests }: { requests: ProviderRequest[] }) {
  const { t, i18n } = useTranslation();
  const [issuesOnly, setIssuesOnly] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const newest = requests[0]?.id ?? 0;
  const previous = useRef(newest);
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = newest;
    if (!list.current || newest <= last || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // History is newest first. Expanding the limit or changing the filter
    // should never draw attention to old entries.
    for (const row of list.current.children) {
      if (Number(row.getAttribute("data-request-id")) <= last) break;
      row.animate([
        { backgroundColor: "color-mix(in srgb, var(--accent) 15%, transparent)",
          boxShadow: "inset 3px 0 var(--accent)", offset: 0.15 },
        { backgroundColor: "transparent", boxShadow: "inset 3px 0 transparent" },
      ], { duration: 1600, easing: "ease-out" });
    }
  }, [newest]);
  if (!requests.length) {
    return (
      <div className="panel">
        <Empty title={t("statistics.emptyRequests")}>
          {t("statistics.emptyRequestsHelp")}
        </Empty>
      </div>
    );
  }
  const rows = requests.map((row) => {
    const outcome = requestOutcome(row);
    if (issuesOnly && !outcome.issue) return null;
    const called = !outcome.local && outcome.label !== "unknown";
    const show = row.show_name || (
      row.provider === "tvmaze" && row.reason !== "shared metadata" && /^\d+$/.test(row.entity)
        ? t("statistics.showNumber", { id: row.entity }) : ""
    );
    const action = activity(row, t);
    const showFirst = show && row.trigger !== "image_cache";
    const subtitle = showFirst ? action : show;
    const details = [
      row.status_code > 0 && `HTTP ${row.status_code}`,
      called && (row.duration_ms >= 1000
        ? t("statistics.seconds", {
            seconds: (row.duration_ms / 1000).toLocaleString(displayLocale(i18n.resolvedLanguage)),
          })
        : t("statistics.duration", { ms: row.duration_ms })),
      called && row.retry_count > 0 && t("statistics.retryNumber", { number: row.retry_count }),
      outcome.local && t("statistics.local"),
    ].filter(Boolean).join(" · ");
    return (
      <li key={row.id} data-request-id={row.id}>
        <div>
          <strong>{showFirst ? show : action}</strong>
          <span>{providerName(row.provider, t)}{subtitle && ` · ${subtitle}`}</span>
        </div>
        <div>
          <span className={`badge ${outcome.tone}`}>{t(`statistics.results.${outcome.label}`)}</span>
          {details && <span>{details}</span>}
        </div>
        <time dateTime={new Date(row.created_at * 1000).toISOString()}>
          {dateLabel(row.created_at)}
        </time>
      </li>
    );
  });
  return (
    <section className="panel request-history" aria-label={t("statistics.recent")}>
      <div className="request-tools">
        <p>{t("statistics.recentHelp")}</p>
        <label>
          <input type="checkbox" checked={issuesOnly} onChange={(e) => setIssuesOnly(e.target.checked)} />
          {t("statistics.issuesOnly")}
        </label>
      </div>
      {rows.some(Boolean) ? <ul ref={list}>{rows}</ul> : <p role="status">{t("statistics.noIssues")}</p>}
    </section>
  );
}
