import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, Laptop, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";
import { api, Busy, dateLabel, resetSession, useApp, useLocal, ErrorState, profileAuth } from "../lib";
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
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [current, setCurrent] = useState("");

  return (
    <div className="settings-columns">
      <section className="panel settings-card">
        <h3>
          <KeyRound size={19} />
          {t("settings.authentication")}
        </h3>
        {method === "password" ? (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              try {
                await api("/auth/password", "POST", { current, password });
                setCurrent("");
                setPassword("");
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
            <label>
              {t("settings.currentPassword")}
              <input
                type="password"
                autoComplete="current-password"
                required
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
              />
            </label>
            <label>
              {t("settings.newPassword")}
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={boot.password_min}
                maxLength={boot.password_max}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <button className="button primary" disabled={busy}>
              {busy && <Busy />}{t("settings.changePassword")}
            </button>
          </form>
        ) : (
          <>
            <p><strong>{t("profile.authNone")}</strong></p>
            <p className="muted">{t("profile.authNoneStatus")}</p>
            {!!profile.is_admin && (
              <NavLink className="button" to="/admin/access/profiles">
                {t("profile.manageAuthentication")}
              </NavLink>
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
