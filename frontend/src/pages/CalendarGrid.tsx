import { released } from "../releaseTime";
import { useLayoutEffect, useRef, useState } from "react";
import { Dialog, localDay, type Prefs } from "../lib";
import type { Release } from "../calendarReleases";
import { CalendarRelease } from "./CalendarRelease";
import { useTranslation } from "react-i18next";
import { dateTimeFormatter, displayLocale } from "../dateFormatting";

type Props = {
  days: Date[];
  date: Date;
  view: string;
  todayKey: string;
  prefs: Prefs;
  groups: Map<string, Release[]>;
  now: number;
  phone: boolean;
  select: (release: Release) => void;
};

export function CalendarGrid({
  days,
  date,
  view,
  todayKey,
  prefs,
  groups,
  now,
  phone,
  select,
}: Props) {
  const { t, i18n } = useTranslation();
  const [selected, setSelected] = useState<Date>();
  const fullDate = dateTimeFormatter(displayLocale(i18n.resolvedLanguage), { dateStyle: "full" });
  const grid = useRef<HTMLDivElement>(null);
  const [rowHeight, setRowHeight] = useState(0);
  useLayoutEffect(() => {
    if (view !== "month") return;
    const observer = new ResizeObserver(([entry]) => {
      setRowHeight(Math.floor(entry.contentRect.height * 7 / days.length));
    });
    observer.observe(grid.current!);
    return () => observer.disconnect();
  }, [view, days.length]);

  const summary = view === "month" && (phone || rowHeight < 62);
  // Reserve the date line, then fit title rows or full release buttons.
  const titleSpace = rowHeight - 28;
  const limit = summary ? Math.max(1, Math.floor(titleSpace / 18))
    : Math.min(3, Math.floor((rowHeight - 34) / 24));
  return (
    <div className="month-grid" ref={grid}>
      {days.map((day) => {
        const key = localDay(day);
        const entries = groups.get(key) ?? [];
        const today = key === todayKey;
        const count = summary ? entries.reduce((sum, item) => sum + item.episodes.length, 0) : 0;
        const visible = view === "week" ? entries : entries.slice(0, limit);
        const remaining = entries.length - visible.length;
        const lines = summary && visible.length
          ? Math.max(1, Math.floor((titleSpace / visible.length - 4) / 14))
          : 1;
        return (
          <div
            key={key}
            className={`day-cell ${day.getMonth() !== date.getMonth() && view === "month" ? "adjacent" : ""} ${key < todayKey ? "past" : ""} ${today ? "today-cell" : ""}`}
          >
            <div className="date-line">
              <span aria-current={today ? "date" : undefined} className={today ? "today-number" : ""}>
                {day.getDate()}
              </span>
              {today && <small>{t("calendar.today").toLocaleUpperCase(displayLocale(i18n.resolvedLanguage))}</small>}
            </div>
            {summary && entries.length > 0 && (
              <button className="day-summary" aria-haspopup="dialog"
                aria-label={[fullDate.format(day), t("calendar.episodes", { count }),
                  ...visible.map(item => item.episodes[0].show_name)].join(", ")}
                onClick={() => setSelected(day)}>
                {visible.map(({ episodes, watched }) => (
                  <span key={episodes[0].id} style={{ WebkitLineClamp: lines }}
                    className={watched === episodes.length ? "completed"
                      : released(episodes[0], prefs.timezone, now) ? "aired" : ""}>
                    {episodes[0].show_name}
                  </span>
                ))}
                {remaining > 0 && <small>+{remaining}</small>}
              </button>
            )}
            {!summary && (
              <div className="day-entries">
                {visible.map((release) => (
                  <CalendarRelease key={release.episodes[0].id} release={release}
                    prefs={prefs} now={now} select={select} />
                ))}
                {remaining > 0 && (
                  <button className="more-episodes" aria-haspopup="dialog" onClick={() => setSelected(day)}>
                    {t("calendar.more", { count: remaining })}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      {selected && (
        <Dialog className="day-releases" title={fullDate.format(selected)} onClose={() => setSelected(undefined)}>
          {(groups.get(localDay(selected)) ?? []).map(release => (
            <CalendarRelease key={release.episodes[0].id} horizon release={release}
              prefs={prefs} now={now} select={item => {
                setSelected(undefined);
                select(item);
              }} />
          ))}
        </Dialog>
      )}
    </div>
  );
}
