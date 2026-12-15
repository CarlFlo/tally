import { episodeCode, episodeDay, localDay, type Episode } from "./lib";
import { i18n } from "./i18n";

export function movePeriod(date: Date, view: string, direction: number) {
  const next = new Date(date);
  if (view === "month") {
    next.setDate(1);
    next.setMonth(next.getMonth() + direction);
  } else {
    next.setDate(next.getDate() + (view === "week" ? 7 : 30) * direction);
  }
  return next;
}

export function calendarRange(date: Date, view: string, weekStart: number) {
  const start = new Date(date.getFullYear(), date.getMonth(), view === "month" ? 1 : date.getDate(), 12);
  if (view !== "agenda") {
    start.setDate(start.getDate() - ((start.getDay() - weekStart + 7) % 7));
  }
  const count = view === "month" ? 42 : view === "week" ? 7 : 30;
  const end = new Date(start);
  end.setDate(end.getDate() + count);
  const from = localDay(start);
  const to = localDay(end);
  return { start, count, from, to, path: `/calendar?from=${from}&to=${to}` };
}

export function calendarReleases(
  episodes: Episode[], timezone: string, from: string, to: string, today: string, filter: string,
) {
  const byDay = new Map<string, Episode[]>();
  let latest = 0;
  let hasHidden = false;
  let hasHiddenUpcoming = false;
  for (const episode of episodes) {
    const day = episodeDay(episode, timezone);
    // The API includes a day on either side for timezone conversion.
    if (day < from || day >= to) continue;
    if (filter !== "all" && !!episode.watched !== (filter === "watched")) {
      hasHidden = true;
      if (day >= today) hasHiddenUpcoming = true;
      continue;
    }
    const group = byDay.get(day);
    if (group) group.push(episode);
    else byDay.set(day, [episode]);
    if (day >= today) latest = Math.max(latest, Date.parse(episode.airstamp) || 0);
  }
  const upcoming = [...byDay.entries()]
    .filter(([day]) => day >= today)
    .sort(([a], [b]) => a.localeCompare(b));
  return { byDay, upcoming, latest, hasHidden, hasHiddenUpcoming };
}

export function groupReleases(episodes: Episode[]): Episode[][] {
  const groups = new Map<string, Episode[]>();
  for (const episode of episodes) {
    const group = groups.get(episode.show_id) || [];
    group.push(episode);
    groups.set(episode.show_id, group);
  }
  return [...groups.values()].map((group) =>
    group.sort((a, b) => a.season - b.season || a.number - b.number),
  );
}

export function releaseLabel(episodes: Episode[]): string {
  if (episodes.length === 1) return episodeCode(episodes[0]);
  const seasons = new Map<number, Episode[]>();
  for (const episode of episodes) {
    const group = seasons.get(episode.season);
    if (group) group.push(episode);
    else seasons.set(episode.season, [episode]);
  }
  return [...seasons.entries()]
    .map(([season, entries]) => {
      const expected = entries[0].season_episode_count;
      if (
        season > 0 &&
        expected &&
        expected > 1 &&
        entries.length === expected &&
        entries.every(
          (ep) => ep.number > 0 && (!ep.type || ep.type === "regular"),
        )
      ) {
        return i18n.t("library.fullSeason", { season });
      }
      return entries.map(episodeCode).join(", ");
    })
    .join(" · ");
}
