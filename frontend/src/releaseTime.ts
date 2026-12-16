import { useEffect, useState } from "react";
import type { Episode } from "./lib";
import { dateTimeFormatter } from "./dateFormatting";
import { i18n } from "./i18n";

export function useNow(interval: number, enabled = true, transitions?: number[]) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    let timer: number;
    function tick() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const time = Date.now();
      setNow(time);
      let delay = interval - time % interval;
      const next = transitions?.find((stamp) => stamp > time);
      if (next) delay = Math.min(delay, next - time);
      timer = window.setTimeout(tick, delay);
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [interval, enabled, transitions]);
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
  if (days) return i18n.t("calendar.countdownDays", { days, hours, minutes });
  if (hours) return i18n.t("calendar.countdownHours", { hours, minutes });
  return i18n.t("calendar.countdownSeconds", { minutes, seconds: seconds % 60 });
}
