import { Handoff, PosterGridSkeleton, ShowSkeleton } from "../Loading";
import { PageHeader } from "../PageHeader";
import { ShowActionsMenu } from "../ShowActionsMenu";
import { ShowAutomationEnrollmentButton } from "../ShowAutomationEnrollment";
import { released } from "../releaseTime";
import { EpisodeRow, FavoriteButton } from "../EpisodeControls";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  Download,
  LayoutGrid,
  List,
  Plus,
  Search,
  Star,
  Tv,
} from "lucide-react";
import {
  api,
  Empty,
  EpisodeDrawer,
  ErrorState,
  Poster,
  dateLabel,
  dateOnly,
  useApp,
  useLocal,
  type Episode,
  type Show,
} from "../lib";
import { invalidateResources } from "../queryInvalidation";

export { AddShow } from "./Discovery";
export function ShowsPage({ onAdd }: { onAdd: () => void }) {
  const { t, i18n } = useTranslation();
  const shows = useLocal<Show[]>("shows", "/shows");
  const [list, setList] = useState(false);
  const [sort, setSort] = useState("title");
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState("all");
  const search = useRef<HTMLInputElement>(null);
  const term = filter.trim().toLowerCase();
  const filtered = !!term || status !== "all";
  const favorites: Show[] = [];
  const others: Show[] = [];
  for (const show of shows.data ?? []) {
    if (status !== "all" && show.status !== status) continue;
    if (term && !show.name.toLowerCase().includes(term)) continue;
    (show.favorite ? favorites : others).push(show);
  }
  const title = useMemo(() => new Intl.Collator(i18n.resolvedLanguage, {
    numeric: true, sensitivity: "base",
  }), [i18n.resolvedLanguage]);
  for (const section of [favorites, others]) {
    section.sort((a, b) => (sort === "premiere" && (b.premiered || "").localeCompare(a.premiered || "")) ||
      title.compare(a.name, b.name));
  }
  const count = favorites.length + others.length;
  function clearFilters() {
    setStatus("all");
    setFilter("");
    search.current?.focus();
  }
  return (
    <div className="page library-page">
      <PageHeader
        title={t("library.title")}
        actions={
          <button className="button primary" onClick={onAdd}>
            <Plus size={18} />
            {t("library.addShow")}
          </button>
        }
      />
      <div className="library-toolbar">
        <div className="search-input">
          <Search size={18} />
          <input
            ref={search}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label={t("library.filter")}
            placeholder={t("library.filterPlaceholder")}
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label={t("library.status")}
        >
          <option value="all">{t("library.all")}</option>
          <option value="Running">{t("library.running")}</option>
          <option value="Ended">{t("library.ended")}</option>
          <option value="To Be Determined">{t("library.tbd")}</option>
        </select>
        <select value={sort} aria-label={t("library.sort")} onChange={e => setSort(e.target.value)}>
          <option value="title">{t("library.byTitle")}</option>
          <option value="premiere">{t("library.byPremiere")}</option>
        </select>
        <div className="segmented">
          <button aria-pressed={!list} aria-label={t("library.grid")} title={t("library.grid")}
            className={list ? "" : "selected"} onClick={() => setList(false)}><LayoutGrid size={16} /></button>
          <button aria-pressed={list} aria-label={t("library.list")} title={t("library.list")}
            className={list ? "selected" : ""} onClick={() => setList(true)}><List size={16} /></button>
        </div>
        {shows.isPending ? (
          <span className="small-text count-placeholder" aria-hidden="true" />
        ) : shows.data && (
          <span className="muted small-text" role="status">{t("library.showCount", { count })}</span>
        )}
      </div>
      <Handoff pending={shows.isPending}>
        {shows.error && <ErrorState error={shows.error} retry={() => shows.refetch()} />}
        {shows.isPending ? (
          <PosterGridSkeleton library />
        ) : !shows.data ? null : !count ? (
          <div className="panel library-empty">
            <Empty
              icon={<Tv size={32} />}
              title={t(filtered ? "library.noMatches" : "library.emptyTitle")}
              action={filtered ? (
                <button className="button" onClick={clearFilters}>
                  {t("library.clearFilters")}
                </button>
              ) : (
                <button className="button primary" onClick={onAdd}>
                  <Plus size={17} />
                  {t("library.explore")}
                </button>
              )}
            >
              {t(filtered ? "library.tryFilter" : "library.emptyHelp")}
            </Empty>
          </div>
        ) : (
          <div className="library-sections">
            {[
              { title: t("library.favorites"), favorite: true, items: favorites },
              { title: t("library.all"), favorite: false, items: others },
            ]
              .filter((group) => group.items.length)
              .map((group) => (
                <section key={group.title} aria-label={group.title}>
                  <h2 className="library-section-title">
                    {group.favorite && <Star size={19} fill="currentColor" />}{" "}
                    {group.title}
                  </h2>
                  <div className={list ? "show-list" : "show-grid"}>
                    {group.items.map((show) => (
                      <div className="show-card-shell" key={show.id}>
                        <FavoriteButton show={show} />
                        <ShowActionsMenu show={show} />
                        <Link
                          className="show-card"
                          to={"/shows/" + show.id}
                          key={show.id}
                        >
                          <div className="show-poster-wrap">
                            <Poster showId={show.id} image={show.image} name={show.name} />
                            <span className="poster-badge">{show.status}</span>
                            <span className="poster-arrow">
                              <ArrowUpRight size={21} />
                            </span>
                          </div>
                          <h3>{show.name}</h3>
                          <p>
                            {show.premiered?.slice(0, 4)}
                            {show.network && ` · ${show.network}`}
                          </p>
                          <div className="progress-track">
                            <i
                              style={{
                                width: `${show.episode_count ? (show.watched_count / show.episode_count) * 100 : 0}%`,
                              }}
                            />
                          </div>
                          <div className="show-progress">
                            <span>
                              {t("library.watchedProgress", { watched: show.watched_count, total: show.episode_count })}
                            </span>
                            {show.episode_count > 0 &&
                            show.watched_count === show.episode_count ? (
                              <span className="completion-badge">
                                <Check size={16} />
                                {t("library.completed")}
                              </span>
                            ) : show.aired_count > 0 &&
                              show.aired_unwatched === 0 ? (
                              <span className="completion-badge">
                                <Check size={16} />
                                {t("library.caughtUp")}
                              </span>
                            ) : null}
                          </div>
                        </Link>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
          </div>
        )}
      </Handoff>
    </div>
  );
}
export function ShowPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const query = useLocal<{
    show: Show;
    episodes: Episode[];
    seasons: any[];
    external_ids: any[];
  }>("show", "/shows/" + id);
  const { boot, notify } = useApp();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const [season, setSeason] = useState<number | null>(null);
  const [episode, setEpisode] = useState<Episode | null>(null);
  const [busy, setBusy] = useState(false);
  if (query.error)
    return (
      <div className="page">
        <ErrorState error={query.error} />
        <Link to="/shows" className="button">
          {t("library.back")}
        </Link>
      </div>
    );
  const back = (
    <Link className="back-link" to="/shows">
      <ArrowLeft size={16} />
      {t("library.title")}
    </Link>
  );
  if (!query.data)
    return (
      <div className="page">
        {back}
        <Handoff pending><ShowSkeleton /></Handoff>
      </div>
    );
  const { show, episodes, external_ids } = query.data;
  const seasons = [...new Set(episodes.map((e) => e.season))].sort(
    (a, b) => b - a,
  );
  const active = season ?? seasons[0];
  const filtered = episodes.filter((e) => e.season === active);
  const releasedInSeason = filtered.filter((e) =>
    released(e, boot.preferences.timezone),
  );
  const releasedSeasonWatched =
    releasedInSeason.length > 0 && releasedInSeason.every((e) => !!e.watched);
  const releasedSeasonDownloaded =
    releasedInSeason.length > 0 && releasedInSeason.every((e) => !!e.downloaded);
  const watched = episodes.filter((e) => !!e.watched).length;
  const aired = episodes.filter((e) => released(e, boot.preferences.timezone));
  const complete = episodes.length > 0 && watched === episodes.length;
  const caughtUp = aired.length > 0 && aired.every((e) => e.watched);
  async function bulk(body: any) {
    setBusy(true);
    try {
      await api("/shows/" + id + "/bulk", "POST", body);
      notify(t("library.statesUpdated"));
      await invalidateResources(cache, ["show", "shows", "calendar"]);
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      {back}
      <Handoff pending={false}>
        <div className="show-detail-hero">
          <Poster showId={show.id} image={show.image} name={show.name} />
          <div>
            <span className="eyebrow">{show.network || t("library.libraryEyebrow")}</span>
            <h1>
              {show.name}
              <span className="accent">.</span>
            </h1>
            <div className="detail-meta">
              <span className="badge">{show.status}</span>
              <span>{show.premiered?.slice(0, 4)}</span>
              {show.rating > 0 && (
                <span>
                  <Star size={15} />
                  {show.rating}
                </span>
              )}
              {show.runtime > 0 && <span>{show.runtime} {t("common.minuteShort")}</span>}
            </div>
            <p className="description">
              {show.summary || t("library.noSummary")}
            </p>
            <div className="genre-list">
              {(JSON.parse(show.genres) || []).map((g: string) => (
                <span key={g}>{g}</span>
              ))}
            </div>
            <div className="show-detail-actions">
              <FavoriteButton show={show} />
              <ShowAutomationEnrollmentButton show={show} />
              <button
                className="button"
                disabled={busy}
                onClick={() => bulk({ aired_only: true, watched: true })}
              >
                <Check size={17} />
                {t("library.markAired")}
              </button>
              <ShowActionsMenu
                show={show}
                detail
                onRemoved={() => navigate("/shows")}
              />
            </div>
          </div>
        </div>
        <div className="detail-progress panel">
          <div>
            <span className="metric-icon mint">
              <Check size={20} />
            </span>
            <strong>
              {watched} <span className="muted">/ {episodes.length}</span>
            </strong>
            <span className="muted">{t("library.episodesWatched")}</span>
            {(complete || caughtUp) && (
              <span className="completion-badge">
                <Check size={17} />
                {complete ? t("library.completed") : t("library.caughtUp")}
              </span>
            )}
          </div>
          <div className="progress-track">
            <i
              style={{
                width: `${episodes.length ? (watched / episodes.length) * 100 : 0}%`,
              }}
            />
          </div>
          <span className="muted small-text">
            {t("library.lastSynced", { date: dateLabel(show.last_checked_at) })}
          </span>
        </div>
        <div className="episode-toolbar">
          <h2>{t("library.episodes")}</h2>
          <span className="episode-legend">
            <i className="watched" />
            {t("library.watched")} <i className="available" />
            {t("library.available")} <i />
            {t("library.upcoming")}
          </span>
          <label className="season-select">
            <select
              value={active ?? ""}
              onChange={(e) => setSeason(Number(e.target.value))}
              aria-label={t("library.season")}
            >
              {seasons.map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? t("library.specials") : t("library.season", { number: n })}
                </option>
              ))}
            </select>
            <ChevronDown size={16} />
          </label>
          <div className="bulk-actions">
            <button
              className="button small"
              disabled={busy || !releasedInSeason.length}
              onClick={() =>
                bulk({
                  season: active,
                  aired_only: true,
                  watched: !releasedSeasonWatched,
                })
              }
            >
              <Check size={16} />
              {releasedSeasonWatched
                ? t("library.unwatchSeason")
                : t("library.watchSeason")}
            </button>
            <button
              className="button small"
              disabled={busy || !releasedInSeason.length}
              onClick={() =>
                bulk({
                  season: active,
                  aired_only: true,
                  downloaded: !releasedSeasonDownloaded,
                })
              }
            >
              <Download size={16} />
              {releasedSeasonDownloaded
                ? t("library.clearDownloadedSeason")
                : t("library.markDownloadedSeason")}
            </button>
          </div>
        </div>
        <div className="panel episode-list">
          {filtered.length ? (
            filtered.map((ep) => (
              <EpisodeRow
                key={ep.id}
                episode={ep}
                onOpen={() => setEpisode(ep)}
              />
            ))
          ) : (
            <Empty title={t("library.shaping")}>
              {t("library.noEpisodes")}
            </Empty>
          )}
        </div>
        <div className="source-links">
          {external_ids
            .filter((e) => e.provider === "tvmaze")
            .map((e) => (
              <a
                key={e.provider}
                href={"https://www.tvmaze.com/shows/" + e.external_id}
                target="_blank"
                rel="noreferrer"
              >
                {t("library.viewTVmaze")}
                <ArrowUpRight size={14} />
              </a>
            ))}
        </div>
      </Handoff>
      {episode && (
        <EpisodeDrawer episode={episode} onClose={() => setEpisode(null)} />
      )}{" "}
    </div>
  );
}
