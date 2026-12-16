import { useQueryClient } from "@tanstack/react-query";
import { Images, Plug } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ConnectionInput } from "../ConnectionInput";
import { api, Busy, ErrorState, useApp, useLocal } from "../lib";
import { invalidateResources } from "../queryInvalidation";
import { UnsavedChangesBar, useUnsavedChangesWarning } from "../UnsavedChangesBar";

const sources = [
  { id: "tmdb", name: "TMDB", url: "https://www.themoviedb.org/settings/api" },
  { id: "fanart", name: "Fanart.tv", url: "https://fanart.tv/get-an-api-key/" },
] as const;
type Source = typeof sources[number]["id"];
type Saved = { revision: number; secrets_configured: Record<Source, boolean> };
type Draft = { revision: number; data: Record<Source, string>; clear_secrets: Record<Source, boolean> };

type TestStatus = "valid" | "rejected" | "unavailable";

function CredentialTest({ provider, credential, saved, name }: {
  provider: Source; credential: string; saved: boolean; name: string;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<TestStatus | "testing" | null>(null);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    setStatus(null);
    return () => pending.current?.abort();
  }, [credential, saved]);

  async function test() {
    const controller = new AbortController();
    pending.current = controller;
    setStatus("testing");
    try {
      const result = await api<{ status: TestStatus }>("/settings/artwork/test", "POST",
        { provider, credential }, controller.signal);
      if (!controller.signal.aborted) setStatus(result.status);
    } catch {
      if (!controller.signal.aborted) setStatus("unavailable");
    }
  }
  return (
    <div className="artwork-test">
      <button className="button small" type="button" onClick={test}
        aria-label={t("artwork.testProvider", { provider: name })}
        disabled={status === "testing" || !(credential ? credential.trim() : saved)}>
        {status === "testing" ? <Busy /> : <Plug size={15} />}
        {t("artwork.test")}
      </button>
      <span role="status" className="small-text" data-result={status}>
        {status && t(`artwork.${status}`)}
      </span>
    </div>
  );
}

export function ArtworkSettings() {
  const { t } = useTranslation();
  const { notify } = useApp();
  const cache = useQueryClient();
  const query = useLocal<Saved>("editable-settings", "/settings/artwork");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  useUnsavedChangesWarning(!!draft, busy, t("common.unsavedNavigation"));
  if (query.error) return <ErrorState error={query.error} retry={() => query.refetch()} />;
  if (!query.data) return <Busy />;
  const saved = query.data;

  function edit(id: Source, value: string, clear = false) {
    const data = { tmdb: "", fanart: "", ...draft?.data, [id]: value };
    const clear_secrets = { tmdb: false, fanart: false, ...draft?.clear_secrets, [id]: clear };
    const dirty = sources.some(({ id }) => data[id] || clear_secrets[id]);
    setDraft(dirty ? { revision: draft?.revision ?? saved.revision, data, clear_secrets } : null);
  }
  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    try {
      await api("/settings/artwork", "PUT", draft);
      setDraft(null);
      await invalidateResources(cache, ["editable-settings", "bootstrap", "shows"]);
      notify(t("artwork.saved"));
    } catch (error) {
      notify((error as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel settings-card client-settings">
      <h3><Images size={19} />{t("artwork.title")}</h3>
      <p className="muted">{t("artwork.description")}</p>
      <fieldset className="client-fields" disabled={busy}>
        {sources.map(({ id, name, url }) => {
          const label = t(`artwork.${id}`);
          const configured = saved.secrets_configured[id];
          const clear = !!draft?.clear_secrets[id];
          return (
            <div key={id}>
              <label htmlFor={"artwork-" + id}>{label}</label>
              <ConnectionInput
                label={label}
                id={"artwork-" + id}
                secret
                maxLength={4096}
                value={draft?.data[id] ?? ""}
                placeholder={configured && !clear ? t("connection.savedPlaceholder") : undefined}
                disabled={clear}
                onChange={event => edit(id, event.target.value)}
              />
              <p className="small-text client-field-help">
                <a className="text-button" href={url} target="_blank" rel="noreferrer">{t("artwork.getKey", { provider: name })} ↗</a>
              </p>
              <CredentialTest key={saved.revision} provider={id} name={name}
                credential={draft?.data[id] ?? ""} saved={configured && !clear} />
              {configured && (
                <label className="client-clear-secret">
                  <input type="checkbox" checked={clear} onChange={event => edit(id, "", event.target.checked)} />
                  {t("connection.clearSaved", { label })}
                </label>
              )}
            </div>
          );
        })}
      </fieldset>
      <UnsavedChangesBar
        hasChanges={!!draft} busy={busy} onSave={save} onRevert={() => setDraft(null)}
        statusLabel={t("common.unsavedChanges")} revertLabel={t("common.revertChanges")}
        saveLabel={t("common.saveChanges")}
      />
    </section>
  );
}
