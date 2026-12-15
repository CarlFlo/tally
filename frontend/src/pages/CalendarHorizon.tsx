import { Clock3, Star } from "lucide-react";
import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { dateTimeFormatter, displayLocale } from "../dateFormatting";
import {
  episodeCode,
  Poster,
  timeLabel,
  type Episode,
  type Prefs,
} from "../lib";
import { countdown, useNow } from "../releaseTime";

// The clock updates only countdown labels. Posters, dates and episode cards
// remain the same React children across ticks.
const Clock = createContext(0);

function ReleaseClock({ latest, children }: { latest: number; children: ReactNode }) {
  const now = useNow(1000, latest);
  return <Clock.Provider value={now}>{children}</Clock.Provider>;
}

function Countdown({ stamp }: { stamp: number }) {
  const now = useContext(Clock);
  if (!Number.isFinite(stamp)) return null;
  return (
    <span className={`release-countdown${stamp <= now ? " available" : ""}`}>
      {countdown(stamp, now)}
    </span>
  );
}

export function CalendarHorizon({
  days,
  latest,
  filtered,
  prefs,
  today,
  select,
  maxHeight,
}: {
  days: [string, Episode[]][];
  latest: number;
  filtered: boolean;
  prefs: Prefs;
  today: string;
  select: (episode: Episode) => void;
  maxHeight?: number;
}) {
  const { t, i18n } = useTranslation();
  const locale = displayLocale(i18n.resolvedLanguage);
  const dayLabel = dateTimeFormatter(locale, { weekday: "short", month: "short", day: "numeric" });
  return (
    <aside
      className="calendar-rail"
      style={
        maxHeight
          ? ({ "--calendar-rail-height": `${maxHeight}px` } as CSSProperties)
          : undefined
      }
    >
      <section className="rail-section horizon-section">
        <div className="section-heading">
          <h3>{t("calendar.onHorizon")}</h3>
        </div>
        {days.length ? (
          <div className="horizon-scroll">
            <ReleaseClock latest={latest}>
              {days.map(([day, entries], index) => (
                <section
                  className={`horizon-day${index === days.length - 1 ? " horizon-day-last" : ""}`}
                  key={day}
                >
                  <h4 className="tiny-label">
                    {day === today
                      ? t("calendar.today").toLocaleUpperCase(locale)
                      : dayLabel.format(new Date(day + "T12:00:00"))}
                  </h4>
                  {entries.map((episode) => (
                    <button
                      className="upcoming-card"
                      key={episode.id}
                      onClick={() => select(episode)}
                    >
                      <Poster
                        image={episode.show_image}
                        name={episode.show_name}
                      />
                      <div>
                        <strong>
                          {!!episode.favorite && (
                            <Star
                              className="calendar-favorite"
                              size={11}
                              fill="currentColor"
                              aria-label={t("calendar.favorite")}
                            />
                          )}
                          {episode.show_name}
                        </strong>
                        <small>
                          {episodeCode(episode)} · {timeLabel(episode, prefs)}
                          <Countdown stamp={Date.parse(episode.airstamp)} />
                        </small>
                      </div>
                    </button>
                  ))}
                </section>
              ))}
            </ReleaseClock>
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
