import { Handoff, ReleaseSkeletons } from "../Loading";
import { PageHeader } from "../PageHeader";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  Check,
  Download,
  ChevronLeft,
  ChevronRight,
  Plus,
  Star,
  Tv,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
  api,
  Empty,
  episodeCode,
  EpisodeDrawer,
  ErrorState,
  localDay,
  Poster,
  timeLabel,
  useApp,
  useLocal,
  type Episode,
} from "../lib";
import { calendarRange, calendarReleases, movePeriod, type Release } from "../calendarReleases";
import { released, useNow } from "../releaseTime";
import { dateTimeFormatter, displayLocale } from "../dateFormatting";
import { ReleaseIcons } from "./CalendarRelease";
import { CalendarGrid } from "./CalendarGrid";
import { CalendarFilter } from "./CalendarFilter";
import { CalendarHorizon } from "./CalendarHorizon";
import { ReleaseGroupDialog } from "./ReleaseGroupDialog";
import { queryKeys } from "../queryKeys";
import { invalidateResources } from "../queryInvalidation";

export function CalendarPage({ onAdd }: { onAdd: () => void }) {
  const { t, i18n } = useTranslation();
  const { boot, notify } = useApp();
  const cache = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const prefs = boot.preferences;
  const dayFormatter = dateTimeFormatter("en-CA", {
    timeZone: prefs.timezone,
  });
  const [date, setDate] = useState(() => new Date(dayFormatter.format(Date.now()) + "T12:00:00"));
  const [view, setView] = useState(prefs.calendar_view || "month");
  const [group, setGroup] = useState<Set<string> | null>(null);
  const [filter, setFilter] = useState("all");
  const [expanded, setExpanded] = useState<string[]>([]);
  const calendarSection = useRef<HTMLElement | null>(null);
  const [calendarHeight, setCalendarHeight] = useState<number>();
  const { start, days, from, to, path, prefetchPath } = useMemo(() => {
    const range = calendarRange(date, view, prefs.week_start);
    const next = calendarRange(movePeriod(date, view, 1), view, prefs.week_start);
    const days = Array.from({ length: range.count }, (_, i) => {
      const day = new Date(range.start);
      day.setDate(day.getDate() + i);
      return day;
    });
    return { ...range, days, prefetchPath: next.path };
  }, [date, view, prefs.week_start]);
  const activePath = useRef(path);
  activePath.current = path;
  const episodes = useQuery<Episode[]>({
    queryKey: queryKeys.calendar(path),
    queryFn: ({ signal }) => api(path, "GET", undefined, signal),
    placeholderData: (prev) => prev,
  });
  // Most airings land on a minute boundary. Wake the grid for off-minute
  // releases as they enter the last hour and again when they become available.
  const transitions = useMemo(() => {
    const times = new Set<number>();
    for (const ep of episodes.data ?? []) {
      const stamp = Date.parse(ep.airstamp);
      if (stamp % 60_000) {
        times.add(stamp - 3_600_000);
        times.add(stamp);
      }
    }
    return [...times].sort((a, b) => a - b);
  }, [episodes.data]);
  const now = useNow(60_000, true, transitions);
  const todayKey = dayFormatter.format(now);
  const checkLibrary = view !== "agenda" && !episodes.isPlaceholderData && episodes.data?.length === 0;
  const presence = useLocal<{ has_shows: boolean }>("shows", "/shows/presence", checkLibrary);
  const showOnboarding = checkLibrary && presence.data?.has_shows === false;
  useEffect(() => {
    const node = calendarSection.current;
    if (!node) return;
    const updateHeight = () => setCalendarHeight(node.getBoundingClientRect().height);
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const queryKey = queryKeys.calendar(prefetchPath);
    void cache.prefetchQuery({
      queryKey,
      queryFn: ({ signal }) => api(prefetchPath, "GET", undefined, signal),
    });
    return () => {
      if (activePath.current !== prefetchPath)
        void cache.cancelQueries({ queryKey, exact: true, type: "inactive" });
    };
  }, [prefetchPath, cache]);
  const all = episodes.data || [];
  const overlayEpisodeId =
    new URLSearchParams(location.search).get("episode") || undefined;
  const selected = overlayEpisodeId
    ? all.find((item) => item.id === overlayEpisodeId) || null
    : null;
  function selectEpisode(episode: Episode) {
    const params = new URLSearchParams(location.search);
    params.set("episode", episode.id);
    navigate(`${location.pathname}?${params.toString()}`, {
      replace: !!overlayEpisodeId,
    });
  }
  function closeEpisode() {
    if (overlayEpisodeId) navigate(-1);
  }
  function selectRelease({ episodes }: Release) {
    if (episodes.length === 1) selectEpisode(episodes[0]);
    else setGroup(new Set(episodes.map((ep) => ep.id)));
  }
  const { byDay, groups, upcoming, hasHidden, hasHiddenUpcoming } = useMemo(
    () => calendarReleases(episodes.data ?? [], prefs.timezone, from, to, todayKey, filter),
    [episodes.data, prefs.timezone, from, to, todayKey, filter],
  );
  function move(direction: number) {
    setExpanded([]);
    setDate((current) => movePeriod(current, view, direction));
  }
  async function changeView(next: string) {
    if (view === next && prefs.calendar_view === next) return;
    setView(next);
    try {
      await api("/preferences", "PATCH", { calendar_view: next });
      await invalidateResources(cache, ["bootstrap"]);
    } catch (e) {
      notify((e as Error).message, true);
    }
  }
  const locale = displayLocale(i18n.resolvedLanguage);
  const heading = view === "month"
    ? dateTimeFormatter(locale, { month: "long", year: "numeric" }).format(date)
    : dateTimeFormatter(locale, { month: "short", day: "numeric" }).formatRange(start, days[days.length - 1]);
  const weekday = dateTimeFormatter(locale, { weekday: "short" });
  const agendaDay = dateTimeFormatter(locale, { month: "short", weekday: "short" });
  return (
    <div className="page calendar-page">
      <PageHeader
        title={t("calendar.yourCalendar")}
        eyebrow={t("calendar.eyebrow")}
        actions={
          <button className="button primary" onClick={onAdd}>
            <Plus size={18} />
            {t("calendar.addShow")}
          </button>
        }
      />
      <div className="calendar-layout">
        <section className="calendar-section" ref={calendarSection}>
          <div className="calendar-toolbar">
            <div className="month-controls">
              <div className="arrows">
                <button
                  className="icon-button"
                  aria-label={t("calendar.previous")}
                  onClick={() => move(-1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  className="icon-button"
                  aria-label={t("calendar.next")}
                  onClick={() => move(1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              <button className="button small" onClick={() => {
                setExpanded([]);
                setDate(new Date(todayKey + "T12:00:00"));
              }}>
                {t("calendar.today")}
              </button>
              <h2>{heading}</h2>
            </div>
            <div className="calendar-toolbar-actions">
              <div className="segmented" aria-label={t("calendar.view")}>
                {["month", "week", "agenda"].map((v) => (
                  <button
                    key={v}
                    className={view === v ? "selected" : ""}
                    aria-pressed={view === v}
                    onClick={() => changeView(v)}
                  >
                    {t(`calendar.${v}`)}
                  </button>
                ))}
              </div>
              <CalendarFilter value={filter} onChange={setFilter} />
            </div>
          </div>
          {episodes.error && (
            <ErrorState
              error={episodes.error}
              retry={() => episodes.refetch()}
            />
          )}
          <div className={"calendar-board view-" + view}>
            {view !== "agenda" && (
              <div className="weekdays">
                {days.slice(0, 7).map((day) => (
                  <span key={localDay(day)}>
                    {weekday.format(day).toLocaleUpperCase(locale)}
                  </span>
                ))}
              </div>
            )}
            {view === "agenda" ? (
              <Handoff className="agenda" pending={episodes.isPending}>
                {episodes.isPending && <ReleaseSkeletons />}
                {days
                  .filter((d) => byDay.has(localDay(d)))
                  .map((d) => (
                    <div className="agenda-day" key={localDay(d)}>
                      <div
                        className={
                          "agenda-date " +
                          (localDay(d) === todayKey ? "is-today" : "")
                        }
                      >
                        <strong>{d.getDate()}</strong>
                        <span>
                          {agendaDay.format(d)}
                        </span>
                      </div>
                      <div>
                        {byDay.get(localDay(d))?.map((ep) => (
                          <button
                            className={`agenda-episode ${ep.watched ? "completed" : released(ep, prefs.timezone, now) ? "aired" : ""}`}
                            key={ep.id}
                            onClick={() => selectEpisode(ep)}
                          >
                            <Poster showId={ep.show_id} image={ep.show_image} name={ep.show_name} />
                            <span>
                              <strong>
                                {!!ep.favorite && (
                                  <Star
                                    className="calendar-favorite"
                                    size={11}
                                    fill="currentColor"
                                    aria-label={t("calendar.favorite")}
                                  />
                                )}
                                {ep.show_name}
                              </strong>
                              <small>
                                {episodeCode(ep)} · {ep.name}
                              </small>
                            </span>
                            <span className="agenda-time">
                              {timeLabel(ep, prefs)}
                            </span>
                            <ReleaseIcons downloaded={!!ep.downloaded} watched={!!ep.watched} />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                {!byDay.size && !episodes.isFetching && !episodes.error && (
                  <Empty
                    icon={<CalendarDays size={28} />}
                    title={t(hasHidden ? "calendar.noMatches" : "calendar.noRangeTitle")}
                    action={hasHidden && (
                      <button className="button small" onClick={() => setFilter("all")}>
                        {t("calendar.allEpisodes")}
                      </button>
                    )}
                  >
                    {t(hasHidden ? "calendar.filterHelp" : "calendar.noRangeHelp")}
                  </Empty>
                )}
              </Handoff>
            ) : (
              <CalendarGrid
                days={days}
                date={date}
                view={view}
                todayKey={todayKey}
                prefs={prefs}
                groups={groups}
                now={now}
                expanded={expanded}
                toggle={(key) => setExpanded((old) =>
                  old.includes(key) ? old.filter((day) => day !== key) : [...old, key],
                )}
                select={selectRelease}
              />
            )}
          </div>
          <div className="calendar-legend">
            <div className="legend">
              <span>
                <i className="legend-dot purple" />
                {t("calendar.upcoming")}
              </span>
              <span>
                <i className="legend-dot aired" />
                {t("calendar.available")}
              </span>
              <span>
                <Star className="calendar-favorite" size={12} fill="currentColor" />
                {t("calendar.favoriteLabel")}
              </span>
              <span>
                <Download size={13} />
                {t("calendar.downloaded")}
              </span>
              <span>
                <Check className="mint-text" size={14} />
                {t("calendar.watched")}
              </span>
            </div>
          </div>
          {showOnboarding && (
            <div className="calendar-onboarding">
              <span className="mini-orbit">
                <Tv size={21} />
              </span>
              <div>
                <strong>{t("calendar.emptyTitle")}</strong>
                <p>{t("calendar.emptyHelp")}</p>
              </div>
              <button className="button primary small" onClick={onAdd}>
                <Plus size={16} />
                {t("calendar.findShow")}
              </button>
            </div>
          )}
        </section>
        <CalendarHorizon
          pending={episodes.isPending}
          days={upcoming}
          now={now}
          filtered={hasHiddenUpcoming}
          prefs={prefs}
          today={todayKey}
          select={selectRelease}
          maxHeight={calendarHeight}
        />
      </div>
      {group && (
        <ReleaseGroupDialog
          episodes={all.filter((ep) => group.has(ep.id))}
          select={(episode) => {
            setGroup(null);
            selectEpisode(episode);
          }}
          close={() => setGroup(null)}
        />
      )}
      {selected && (
        <EpisodeDrawer
          episode={selected}
          onClose={closeEpisode}
          replaceNavigation={!!overlayEpisodeId}
        />
      )}
    </div>
  );
}
