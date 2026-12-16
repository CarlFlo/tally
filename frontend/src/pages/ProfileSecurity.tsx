import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, Laptop, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { NewPasswordFields, PasswordField } from "../PasswordFields";
import { api, Busy, Dialog, dateLabel, resetSession, useApp, useLocal, ErrorState, profileAuth } from "../lib";
import { invalidateResources } from "../queryInvalidation";

type Session = {
  id: string;
  current: boolean;
  user_agent: string;
  last_seen: number;
};

export function ProfileSecurity() {
  const { t } = useTranslation();
  const { boot, notify } = useApp();
  const cache = useQueryClient();
  const sessions = useLocal<Session[]>("sessions", "/auth/sessions");
  const profile = boot.profile!;
  const method = profileAuth(profile);
  const [setup, setSetup] = useState(false);

  return (
    <div className="settings-columns">
      <section className="panel settings-card">
        <h3>
          <KeyRound size={19} />
          {t("settings.authentication")}
        </h3>
        {method === "password" ? (
          <PasswordForm />
        ) : (
          <>
            <p><strong>{t("profile.authNone")}</strong></p>
            <p className="muted">{t("profile.authNoneStatus")}</p>
            <button className="button" onClick={() => setSetup(true)}>
              {t("profile.manageAuthentication")}
            </button>
            {setup && (
              <Dialog title={t("profile.manageAuthentication")} onClose={() => setSetup(false)}>
                <PasswordForm setup />
              </Dialog>
            )}
          </>
        )}
      </section>
      <section className="panel settings-card">
        <h3>
          <ShieldCheck size={19} />
          {t("settings.sessionsTitle")}
        </h3>
        {sessions.isPending ? <Busy /> : sessions.error ? (
          <ErrorState error={sessions.error} retry={() => sessions.refetch()} />
        ) : sessions.data.length ? (
          sessions.data.map((session) => (
            <div className="session-row" key={session.id}>
              <Laptop size={21} />
              <div>
                <strong>{session.current ? t("settings.thisBrowser") : t("settings.browserSession")}</strong>
                <small>{session.user_agent.slice(0, 90)}</small>
                <small>{t("settings.lastActive", { date: dateLabel(session.last_seen) })}</small>
              </div>
              <button
                className="icon-button"
                aria-label={t("settings.revokeSession")}
                onClick={async () => {
                  try {
                    await api("/auth/sessions/" + session.id, "DELETE");
                    if (session.current) resetSession();
                    else await invalidateResources(cache, ["bootstrap", "sessions"]);
                    notify(t("settings.sessionRevoked"));
                  } catch (error) {
                    notify((error as Error).message, true);
                  }
                }}
              >
                <X size={17} />
              </button>
            </div>
          ))
        ) : (
          <p className="muted">{t("settings.noSessions")}</p>
        )}
      </section>
    </div>
  );
}

function PasswordForm({ setup = false }: { setup?: boolean }) {
  const { t } = useTranslation();
  const { notify } = useApp();
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
          await api("/auth/password", "POST", { current, password });
          setCurrent("");
          setPassword("");
          setRevision((value) => value + 1);
          await invalidateResources(cache, ["bootstrap", "sessions"]);
          notify(t("settings.passwordChanged"));
        } catch (error) {
          notify((error as Error).message, true);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="muted">{t("settings.passwordChangeHelp")}</p>
      <div key={revision}>
        {!setup && (
          <PasswordField label={t("settings.currentPassword")} value={current} onChange={setCurrent} />
        )}
        <NewPasswordFields password={password} setPassword={setPassword} />
      </div>
      <button className="button primary" disabled={busy}>
        {busy && <Busy />}{setup ? t("passwordGate.setNewPassword") : t("settings.changePassword")}
      </button>
    </form>
  );
}
