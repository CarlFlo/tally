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
import { calendarRange, calendarReleases, movePeriod } from "../calendarReleases";
import { useNow } from "../releaseTime";
import { dateTimeFormatter, displayLocale } from "../dateFormatting";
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
  const now = useNow(60_000);
  const todayKey = dateTimeFormatter("en-CA", {
    timeZone: prefs.timezone,
  }).format(now);
  const today = new Date(todayKey + "T12:00:00");
  const [date, setDate] = useState(today);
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
  const { byDay, upcoming, latest, hasHidden, hasHiddenUpcoming } = useMemo(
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
                setDate(today);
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
              <div className="agenda">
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
                            className={`agenda-episode ${ep.watched || ep.downloaded ? "completed" : ep.favorite ? "favorite" : ""}`}
                            key={ep.id}
                            onClick={() => selectEpisode(ep)}
                          >
                            <Poster image={ep.show_image} name={ep.show_name} />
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
                            <span className="agenda-state-icons">
                              {!!ep.downloaded && (
                                <Download className="mint-text" size={17} aria-label={t("calendar.downloaded")} />
                              )}
                              {!!ep.watched && (
                                <Check className="mint-text" size={18} aria-label={t("calendar.watched")} />
                              )}
                            </span>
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
              </div>
            ) : (
              <CalendarGrid
                days={days}
                date={date}
                view={view}
                todayKey={todayKey}
                prefs={prefs}
                byDay={byDay}
                expanded={expanded}
                expand={(key) => setExpanded((old) => [...old, key])}
                select={(entries) =>
                  entries.length === 1
                    ? selectEpisode(entries[0])
                    : setGroup(new Set(entries.map((ep) => ep.id)))
                }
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
                <i className="legend-dot amber" />
                {t("calendar.favoriteLabel")}
              </span>
              <span>
                <i className="legend-dot mint" />
                {t("calendar.completedLegend")}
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
          days={upcoming}
          latest={latest}
          filtered={hasHiddenUpcoming}
          prefs={prefs}
          today={todayKey}
          select={selectEpisode}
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
