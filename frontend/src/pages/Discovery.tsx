import { Handoff, PosterGridSkeleton } from "../Loading";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Check, Plus, Search, Star, X } from "lucide-react";
import { api, Dialog, Empty, ErrorState, Poster, useApp } from "../lib";
import { useLibraryActions, type Candidate } from "../LibraryActions";
import { queryKeys } from "../queryKeys";
import { useDebouncedValue } from "../useDebouncedValue";

type DiscoveryResult = Candidate & {
  image_context?: string;
  poster_context?: string;
  show: {
    summary?: string;
    premiered?: string;
    status?: string;
    network?: { name: string } | null;
    webChannel?: { name: string } | null;
    image?: { medium?: string };
    externals?: { thetvdb?: number; imdb?: string };
    rating?: { average: number };
    genres?: string[];
  };
};

export function AddShow({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const term = query.trim().replace(/\s+/g, " ");
  const browsing = !term;
  const tooShort = Array.from(term).length < 2;
  const debounced = useDebouncedValue(term, 350);
  // Detach the previous query immediately so its request can be cancelled.
  const searchTerm = !tooShort && term === debounced ? term : "";
  const [selected, setSelected] = useState<DiscoveryResult | null>(null);
  const { boot, notify } = useApp();
  const library = useLibraryActions();
  const suggestions = useQuery<DiscoveryResult[]>({
    queryKey: queryKeys.showSuggestions(),
    queryFn: ({ signal }) =>
      api("/shows/suggestions", "GET", undefined, signal),
    enabled: browsing,
    staleTime: 12 * 60 * 60_000,
    retry: false,
  });
  const search = useQuery<DiscoveryResult[]>({
    queryKey: queryKeys.showSearch(searchTerm.toLowerCase()),
    queryFn: ({ signal }) =>
      api(
        "/shows/search?q=" + encodeURIComponent(searchTerm),
        "GET",
        undefined,
        signal,
      ),
    enabled: !!searchTerm,
    staleTime: 10 * 60_000,
    retry: false,
  });
  const results = browsing ? suggestions : search;
  const pending = (browsing || !tooShort) && results.isPending;
  function addButton(result: Candidate) {
    const followed = library.followed(result);
    return (
      <button
        type="button"
        className={`button small discovery-action ${followed ? "added" : "primary"}`}
        aria-pressed={followed}
        onClick={() => library.toggle(result)}
      >
        {followed ? <Check size={17} /> : <Plus size={17} />}
        <span>{followed ? t("discovery.added") : t("common.add")}</span>
      </button>
    );
  }
  return (
    <>
      <Dialog
        title={t("discovery.title")}
        onClose={onClose}
        className="discovery-dialog"
      >
        <p className="muted dialog-subtitle">
          <span aria-hidden={!browsing}>{t("discovery.browsingHelp")}</span>
          <span aria-hidden={browsing}>{t("discovery.searchHelp")}</span>
        </p>
        <div className="search-input large-search">
          <Search size={21} />
          <input
            ref={input}
            data-autofocus
            aria-label={t("discovery.searchLabel")}
            placeholder={t("discovery.search")}
            value={query}
            maxLength={200}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              className="icon-button"
              aria-label={t("discovery.clear")}
              onClick={() => {
                setQuery("");
                input.current?.focus();
              }}
            >
              <X size={17} />
            </button>
          )}
        </div>
        <div className="discovery-label">
          <span className="eyebrow">
            {browsing ? t("discovery.recently") : t("discovery.results")}
          </span>
          {library.pending > 0 && (
            <span className="muted small-text">
              {t("discovery.queued", { count: library.pending })}
            </span>
          )}
        </div>
        <Handoff pending={pending} label={t("discovery.finding")}>
          {results.error && (
            <ErrorState error={results.error} retry={() => results.refetch()} />
          )}
          {!browsing && tooShort ? (
            <Empty title={t("discovery.keepTyping")} icon={<Search size={24} />}>
              {t("discovery.twoChars")}
            </Empty>
          ) : results.isPending ? (
            <PosterGridSkeleton />
          ) : results.error && !results.data ? null : !results.data?.length ? (
            <Empty title={browsing ? t("discovery.findStory") : t("discovery.noShows")}>
              {browsing
                ? t("discovery.startWatchlist")
                : t("discovery.tryAnother")}
            </Empty>
          ) : (
            <div className="discovery-grid">
              {results.data.map((result) => (
                <article className="search-show-card" key={result.show.id}>
                  <button
                    type="button"
                    className="discovery-card-main"
                    onClick={() => setSelected(result)}
                    aria-label={t("discovery.about", { name: result.show.name })}
                  />
                  <div className="discovery-poster-wrap">
                    <Poster
                      external={result.show.externals}
                      image={result.show.image?.medium}
                      imageContext={result.image_context}
                      posterContext={result.poster_context}
                      name={result.show.name}
                    />
                    <div className="discovery-add">{addButton(result)}</div>
                  </div>
                  <h3>
                    {result.show.name}{" "}
                    <span>{result.show.premiered?.slice(0, 4)}</span>
                  </h3>
                  <p>
                    {result.show.network?.name ||
                      result.show.webChannel?.name ||
                      result.show.status}
                  </p>
                  {result.show.rating && result.show.rating.average > 0 && (
                    <span className="discovery-rating">
                      <Star size={12} />
                      {result.show.rating.average}
                    </span>
                  )}
                </article>
              ))}
            </div>
          )}
        </Handoff>
        <div className="dialog-footnote">{t("discovery.footnote")}</div>
        {boot.preferences.debug_mode && (
          <button
            className="text-button debug-button"
            onClick={() =>
              notify(
                t("discovery.previewAddFailed"),
                true,
                () => notify(t("discovery.previewRetry")),
              )
            }
          >
            {t("discovery.previewFailure")}
          </button>
        )}
      </Dialog>
      {selected && (
        <Dialog
          title={selected.show.name}
          onClose={() => setSelected(null)}
          className="discovery-details"
        >
          <div className="discovery-detail-content">
            <Poster
              external={selected.show.externals}
              image={selected.show.image?.medium}
              imageContext={selected.image_context}
              posterContext={selected.poster_context}
              name={selected.show.name}
            />
            <div>
              <div className="detail-meta">
                <span>{selected.show.status}</span>
                <span>{selected.show.premiered?.slice(0, 4)}</span>
                {selected.show.rating && selected.show.rating.average > 0 && (
                  <span>
                    <Star size={14} />
                    {selected.show.rating.average}
                  </span>
                )}
              </div>
              <p className="description">
                {selected.show.summary || t("discovery.noSummary")}
              </p>
              <div className="genre-list">
                {selected.show.genres?.map((g: string) => (
                  <span key={g}>{g}</span>
                ))}
              </div>
            </div>
            {addButton(selected)}
          </div>
        </Dialog>
      )}
    </>
  );
}
