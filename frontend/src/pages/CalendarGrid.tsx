import { released } from "../releaseTime";
import { useState } from "react";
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
  const summary = phone && view === "month";
  return (
    <div className="month-grid">
      {days.map((day) => {
        const key = localDay(day);
        const entries = groups.get(key) ?? [];
        const today = key === todayKey;
        const count = summary ? entries.reduce((sum, item) => sum + item.episodes.length, 0) : 0;
        const dayState = summary && entries.every(item => item.watched === item.episodes.length)
          ? "completed"
          : summary && entries.some(item => released(item.episodes[0], prefs.timezone, now)) ? "aired" : "";
        const visible = view === "week" ? entries : entries.slice(0, 3);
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
              <button className={`day-summary ${dayState}`} aria-haspopup="dialog"
                aria-label={fullDate.format(day) + ", " + t("calendar.episodes", { count })}
                onClick={() => setSelected(day)}>
                {count}
              </button>
            )}
            {!summary && (
              <div className="day-entries">
                {visible.map((release) => (
                  <CalendarRelease key={release.episodes[0].id} release={release}
                    prefs={prefs} now={now} select={select} />
                ))}
                {entries.length > 3 && view !== "week" && (
                  <button className="more-episodes" aria-haspopup="dialog" onClick={() => setSelected(day)}>
                    {t("calendar.more", { count: entries.length - 3 })}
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
