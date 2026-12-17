import { Handoff, ReleaseSkeletons } from "../Loading";
import { ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { createContext, useContext, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { dateTimeFormatter, displayLocale } from "../dateFormatting";
import { localDay, type Prefs } from "../lib";
import { countdown, useNow } from "../releaseTime";
import type { Release } from "../calendarReleases";
import { CalendarRelease } from "./CalendarRelease";

// Only releases in their final hour subscribe to the shared seconds clock.
const Clock = createContext(0);
const hour = 3_600_000;

function ReleaseClock({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const now = useNow(1000, enabled);
  return <Clock.Provider value={now}>{children}</Clock.Provider>;
}

function LiveCountdown({ stamp }: { stamp: number }) {
  return <Countdown stamp={stamp} now={useContext(Clock)} />;
}

function Countdown({ stamp, now }: { stamp: number; now: number }) {
  return (
    <span className={`release-countdown${stamp <= now ? " available" : ""}`}>
      {countdown(stamp, now)}
    </span>
  );
}

export function CalendarHorizon({
  days, pending, now, filtered, prefs, today, select, maxHeight,
}: {
  pending: boolean;
  days: [string, Release[]][];
  now: number;
  filtered: boolean;
  prefs: Prefs;
  today: string;
  select: (release: Release) => void;
  maxHeight?: number;
}) {
  const { t, i18n } = useTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const dayLabel = dateTimeFormatter(displayLocale(i18n.resolvedLanguage), {
    weekday: "short", month: "short", day: "numeric",
  });
  const tomorrow = new Date(today + "T12:00:00");
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowKey = localDay(tomorrow);
  function heading(day: string) {
    if (day === today) return t("calendar.today");
    if (day === tomorrowKey) return t("calendar.tomorrow");
    return dayLabel.format(new Date(day + "T12:00:00"));
  }
  const live = ({ stamp }: Release) => stamp > now && stamp - now <= hour;
  return (
    <aside
      className={`calendar-rail${collapsed ? " collapsed" : ""}`}
      style={maxHeight ? ({ "--calendar-rail-height": `${maxHeight}px` } as CSSProperties) : undefined}
    >
      <section className="rail-section horizon-section">
        <div className="section-heading">
          <h3>{t("calendar.onHorizon")}</h3>
          <button
            className="icon-button"
            aria-label={t("calendar.onHorizon")}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}
          </button>
        </div>
        {collapsed ? null : pending || days.length ? (
          <div className="horizon-scroll">
            <Handoff pending={pending}>
              {pending && <ReleaseSkeletons />}
              <ReleaseClock enabled={days.some(([, entries]) => entries.some(live))}>
                {days.map(([day, entries]) => (
                  <section className="horizon-day" key={day}>
                    <h4 className="tiny-label">
                      {heading(day)}
                      <span>{t("calendar.episodes", {
                        count: entries.reduce((sum, entry) => sum + entry.episodes.length, 0),
                      })}</span>
                    </h4>
                    {entries.map((release) => (
                      <CalendarRelease key={release.episodes[0].id} horizon
                        release={release} prefs={prefs} now={now} select={select}>
                        {Number.isFinite(release.stamp) && (
                          live(release)
                            ? <LiveCountdown stamp={release.stamp} />
                            : <Countdown stamp={release.stamp} now={now} />
                        )}
                      </CalendarRelease>
                    ))}
                  </section>
                ))}
              </ReleaseClock>
            </Handoff>
          </div>
        ) : (
          <div className="rail-empty">
            <div className="orbit-art">
              <span />
              <span />
              <Clock3 size={25} />
            </div>
            <h4>{t(filtered ? "calendar.noMatches" : "calendar.horizonEmptyTitle")}</h4>
            <p>{t(filtered ? "calendar.filterHelp" : "calendar.horizonEmptyHelp")}</p>
          </div>
        )}
      </section>
    </aside>
  );
}
