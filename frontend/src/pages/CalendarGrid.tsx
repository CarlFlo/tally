import { localDay, type Prefs } from "../lib";
import type { Release } from "../calendarReleases";
import { CalendarRelease } from "./CalendarRelease";
import { useTranslation } from "react-i18next";
import { displayLocale } from "../dateFormatting";

type Props = {
  days: Date[];
  date: Date;
  view: string;
  todayKey: string;
  prefs: Prefs;
  groups: Map<string, Release[]>;
  now: number;
  expanded: string[];
  toggle: (day: string) => void;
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
  expanded,
  toggle,
  select,
}: Props) {
  const { t, i18n } = useTranslation();
  return (
    <div className="month-grid">
      {days.map((day) => {
        const key = localDay(day);
        const entries = groups.get(key) ?? [];
        const today = key === todayKey;
        const open = expanded.includes(key);
        const visible = open || view === "week" ? entries : entries.slice(0, 3);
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
            <div className="day-entries">
              {visible.map((release) => (
                <CalendarRelease key={release.episodes[0].id} release={release}
                  prefs={prefs} now={now} select={select} />
              ))}
              {entries.length > 3 && view !== "week" && (
                <button className="more-episodes" aria-expanded={open} onClick={() => toggle(key)}>
                  {open ? t("calendar.showLess") : t("calendar.more", { count: entries.length - 3 })}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
