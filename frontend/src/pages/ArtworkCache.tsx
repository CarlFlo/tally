import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HardDrive, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, Busy, bytes, Confirm, ErrorState, useApp } from "../lib";
import { queryKeys } from "../queryKeys";
import "./artwork-cache.css";

const categories = ["backdrops", "posters", "legacy", "listings"] as const;
type Usage = Record<typeof categories[number], { count: number; bytes: number }>;
const path = "/settings/artwork/cache";
const size = (n: number) => n ? bytes(n) : "0 B";

export function ArtworkCache() {
  const { t } = useTranslation();
  const { notify } = useApp();
  const cache = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const queryKey = queryKeys.artworkCache();
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => api<Usage>(path, "GET", undefined, signal),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const clear = useMutation({
    mutationFn: () => api<Usage>(path, "DELETE"),
    onSuccess: data => {
      cache.setQueryData(queryKey, data);
      notify(t("artCache.cleared"));
    },
    onError: () => cache.invalidateQueries({ queryKey }),
  });
  if (query.error) return <ErrorState error={query.error} retry={() => query.refetch()} />;
  if (!query.data) return <Busy />;
  const usage = query.data;
  const rows = categories.filter(key => key !== "legacy" || usage.legacy.count);
  const total = rows.reduce((sum, key) => sum + usage[key].bytes, 0);
  const files = usage.posters.count + usage.backdrops.count + usage.legacy.count;
  const busy = clear.isPending;
  return (
    <section className="panel settings-card artwork-cache" aria-labelledby="cache-heading">
      <h3 id="cache-heading">
        <HardDrive size={19} />{t("artCache.title")}
      </h3>
      <div className="cache-total" aria-live="polite">
        <strong>{size(total)}</strong>
        <span className="muted">{t("artCache.files", { count: files })}</span>
      </div>
      <div className="cache-bar" aria-hidden="true">
        {rows.map(key => <span key={key} className={key} style={{ flexGrow: usage[key].bytes }} />)}
      </div>
      <dl>
        {rows.map(key => (
          <div key={key}>
            <dt><i className={key} />{t(`artCache.${key}`)} <span className="muted">({usage[key].count})</span></dt>
            <dd>{size(usage[key].bytes)}</dd>
          </div>
        ))}
      </dl>
      <p className="muted">{t("artCache.help")}</p>
      <button className="button" disabled={busy || !(files + usage.listings.count)} onClick={() => setConfirm(true)}>
        <Trash2 size={16} />{t("artCache.clear")}
      </button>
      {confirm && <Confirm title={t("artCache.clear")} message={t("artCache.confirm")}
        onClose={() => setConfirm(false)} onConfirm={async () => { await clear.mutateAsync(); }} />}
    </section>
  );
}
