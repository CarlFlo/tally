import { useEffect, useState } from "react";
import type { Episode } from "./lib";
import { dateTimeFormatter } from "./dateFormatting";
import { i18n } from "./i18n";
export function useNow(interval = 1000, until = Infinity) {
  const [now, setNow] = useState(Date.now);
  const running = now < until;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(timer);
  }, [interval, running]);
  return now;
}
export function released(ep: Episode, timezone: string, now = Date.now()) {
  const stamp = Date.parse(ep.airstamp);
  if (Number.isFinite(stamp)) return stamp <= now;
  const today = dateTimeFormatter("en-CA", { timeZone: timezone }).format(
    now,
  );
  return !!ep.airdate && ep.airdate < today;
}
export function countdown(stamp: number, now: number) {
  const seconds = Math.max(0, Math.ceil((stamp - now) / 1000));
  if (!seconds) return i18n.t("calendar.available");
  const days = Math.floor(seconds / 86400),
    hours = Math.floor((seconds % 86400) / 3600),
    minutes = Math.floor((seconds % 3600) / 60);
  return days
    ? i18n.t("calendar.countdownDays", { days, hours, minutes })
    : i18n.t("calendar.countdownTime", {
        hours: hours ? hours + "h " : "",
        minutes,
        seconds: seconds % 60,
      });
}
