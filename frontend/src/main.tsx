import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { AlertCircle, CalendarDays, Download, Search, Tv } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { AdminRoute } from "./AdminRoute";
import { HeaderProfileMenu } from "./HeaderProfileMenu";
import { InboxDropdown } from "./InboxDropdown";
import {
  api,
  AppContext,
  Busy,
  ErrorState,
  queryClient,
  type Boot,
} from "./lib";
import { LibraryActionsProvider } from "./LibraryActions";
import { LoginAppearance } from "./LoginAppearance";
import { Logo } from "./Logo";
import { LiveUpdates } from "./LiveUpdates";
import { Notice, type Toast } from "./Notice";
import { CalendarPage } from "./pages/Calendar";
import { CalendarBackdrop } from "./pages/CalendarBackdrop";
import { Credits } from "./Credits";
import { AddShow, ShowPage, ShowsPage } from "./pages/Shows";
import { PasswordGate } from "./PasswordGate";
import { HeaderAppearance } from "./ProfileAppearance";
import { ProfilePicker } from "./ProfilePicker";
import { RegisterProfile } from "./RegisterProfile";
import { queryKeys } from "./queryKeys";
import { invalidateResources } from "./queryInvalidation";
import { LocalizationProvider, useLocalization } from "./i18n";

import "./style.css";
import "./activity.css";
import "./workspace.css";
import "./calendar.css";

const SearchPage = lazy(() =>
  import("./pages/Search").then((module) => ({ default: module.SearchPage })),
);
const DownloadsPage = lazy(() =>
  import("./pages/Downloads").then((module) => ({ default: module.DownloadsPage })),
);
const TorrentAutomationPage = lazy(() =>
  import("./pages/TorrentAutomation").then((module) => ({ default: module.TorrentAutomationPage })),
);
const PreviousTorrentRunsPage = lazy(() =>
  import("./pages/PreviousTorrentRuns").then((module) => ({ default: module.PreviousTorrentRunsPage })),
);
const LogsPage = lazy(() =>
  import("./pages/Logs").then((module) => ({ default: module.LogsPage })),
);
const SettingsPage = lazy(() =>
  import("./pages/Operations").then((module) => ({
    default: module.SettingsPage,
  })),
);
const ProfilesSettingsPage = lazy(() =>
  import("./pages/ProfilesSettings").then((module) => ({
    default: module.ProfilesSettingsPage,
  })),
);
const SystemPage = lazy(() =>
  import("./pages/System").then((module) => ({ default: module.SystemPage })),
);

function LocaleFallbackNotice() {
  const { t } = useTranslation();
  const { requestedLocale, activeLocale, localeStatus } = useLocalization();
  if (requestedLocale === activeLocale) return null;
  const status = localeStatus(requestedLocale);
  const reason = !status
    ? t("language.missingFile")
    : status.valid
      ? t("language.loadFailed")
      : status.error_code
        ? t(status.error_code, { defaultValue: status.error })
        : status.error || t("profile.localeUnavailable");
  return (
    <div className="public-warning" role="status">
      <AlertCircle size={19} />
      <span>
        {t("language.fallbackNotice")} {reason}
      </span>
    </div>
  );
}

function RouteFallback() {
  return (
    <div className="page">
      <Busy />
    </div>
  );
}

function App() {
  const { t } = useTranslation();
  const bootstrap = useQuery<Boot>({
    queryKey: queryKeys.bootstrap(),
    queryFn: ({ signal }) => api("/bootstrap", "GET", undefined, signal),
  });
  const [add, setAdd] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toast = toasts[0] || null;
  function setToast(value: Toast | null) {
    setToasts((old) =>
      value
        ? value.error
          ? [...old.filter((t) => t.error), value]
          : old.some((t) => t.error)
            ? old
            : [value]
        : old.slice(1),
    );
  }
  const location = useLocation();
  const pageKey = (["calendar", "shows", "search", "downloads"] as const).find(
    (key) => location.pathname.startsWith("/" + key),
  );
  const pageLabel = pageKey
    ? t(`nav.${pageKey}`)
    : location.pathname.startsWith("/admin")
      ? t("nav.administration")
      : location.pathname.startsWith("/account")
        ? t("nav.profile")
        : t("brand.tagline");
  const boot = bootstrap.data;
  const notify = (message: string, error = false, retry?: () => void) =>
    setToast({ message, error, retry });
  useEffect(() => {
    setAdd(false);
  }, [location.key]);
  useEffect(() => {
    const revalidate = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    const sessionChanged = (event: StorageEvent) => {
      if (event.key === "tally-session-change") {
        queryClient.clear();
        window.location.reload();
      }
    };
    window.addEventListener("pageshow", revalidate);
    window.addEventListener("storage", sessionChanged);
    return () => {
      window.removeEventListener("pageshow", revalidate);
      window.removeEventListener("storage", sessionChanged);
    };
  }, []);
  useEffect(() => {
    if (!boot) return;
    const theme =
      (boot.profile ? boot.preferences?.theme : boot.browser_theme) ||
      "system";
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("tally-theme", theme);
    } catch {
      // Theme application must still work when browser storage is unavailable.
    }
  }, [boot?.preferences?.theme, boot?.browser_theme, boot?.profile?.id]);
  useEffect(() => {
    if (boot?.profile && !boot.restricted && !boot.preferences_initialized) {
      void api("/preferences", "PATCH", {
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
        .then(() => invalidateResources(queryClient, ["bootstrap"]))
        .catch(() => {});
    }
  }, [boot?.profile?.id, boot?.preferences_initialized, boot?.restricted]);
  useEffect(() => {
    document.title = "Tally · " + pageLabel;
  }, [pageLabel]);
  if (bootstrap.isPending)
    return (
      <div className="startup">
        <Logo />
        <Busy />
      </div>
    );
  if (bootstrap.error)
    return (
      <div className="startup">
        <Logo />
        <ErrorState error={bootstrap.error} retry={() => bootstrap.refetch()} />
      </div>
    );
  if (!boot) return null;
  return (
    <LocalizationProvider profileLocale={boot.profile?.locale}>
    <AppContext.Provider value={{ boot, notify }}>
      <LibraryActionsProvider>
        <LiveUpdates enabled />
        {!boot.profile ? (
          <>
            {" "}
            <LoginAppearance boot={boot} />
            <Routes>
              <Route path="/login/new" element={<RegisterProfile />} />
              <Route
                path="/login"
                element={<ProfilePicker boot={boot} notify={notify} />}
              />
              <Route
                path="/login/:profileId"
                element={<ProfilePicker boot={boot} notify={notify} />}
              />
              <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
          </>
        ) : boot.restricted ? (
          <PasswordGate notify={notify} />
        ) : (
          <div className="app-shell">
            <div className="main-shell">
              <header className="topbar">
                <NavLink to="/calendar" className="brand-link">
                  <Logo />
                </NavLink>
                <nav id="main-navigation" aria-label={t("accessibility.mainNavigation")}>
                  <div className="nav-group">
                    <NavLink to="/calendar">
                      <CalendarDays size={19} />
                      <span>{t("nav.calendar")}</span>
                    </NavLink>
                    <NavLink to="/shows">
                      <Tv size={19} />
                      <span>{t("nav.shows")}</span>
                    </NavLink>
                    {boot.torrent_search_enabled && (
                      <NavLink to="/search">
                        <Search size={19} />
                        <span>{t("nav.search")}</span>
                      </NavLink>
                    )}
                    {boot.torrent_downloads_enabled && (
                      <NavLink to="/downloads">
                        <Download size={19} />
                        <span>{t("nav.downloads")}</span>
                      </NavLink>
                    )}
                  </div>
                </nav>
                <div className="topbar-right">
                  <InboxDropdown />
                  <HeaderAppearance />
                  <HeaderProfileMenu />
                </div>
              </header>
              {boot.warning && (
                <div className="public-warning" role="alert">
                  <AlertCircle size={19} />
                  {boot.warning}
                </div>
              )}
              <LocaleFallbackNotice />
              <main id="main">
                {boot.preferences.calendar_backdrop && (
                  <CalendarBackdrop key={boot.profile.id} profile={boot.profile.id} />
                )}
                <Suspense fallback={<RouteFallback />}>
                  <Routes>
                    <Route
                      path="/calendar"
                      element={<CalendarPage onAdd={() => setAdd(true)} />}
                    />
                    <Route
                      path="/shows"
                      element={<ShowsPage onAdd={() => setAdd(true)} />}
                    />
                    <Route path="/shows/:id" element={<ShowPage />} />
                    <Route
                      path="/search"
                      element={
                        boot.torrent_search_enabled ? (
                          <SearchPage />
                        ) : (
                          <Navigate to="/calendar" replace />
                        )
                      }
                    />
                    <Route
                      path="/search/automation"
                      element={
                        boot.torrent_search_enabled && boot.profile.is_admin ? (
                          <TorrentAutomationPage />
                        ) : (
                          <Navigate to="/search" replace />
                        )
                      }
                    />
                    <Route
                      path="/search/runs"
                      element={
                        boot.torrent_search_enabled ? (
                          <PreviousTorrentRunsPage />
                        ) : (
                          <Navigate to="/calendar" replace />
                        )
                      }
                    />
                    <Route
                      path="/downloads"
                      element={
                        boot.torrent_downloads_enabled ? (
                          <DownloadsPage />
                        ) : (
                          <Navigate to="/calendar" replace />
                        )
                      }
                    />
                    <Route
                      path="/logs"
                      element={
                        !!boot.profile.is_admin ? (
                          <Navigate to="/admin/operations/logs" replace />
                        ) : (
                          <LogsPage personal />
                        )
                      }
                    />
                    <Route element={<AdminRoute />}>
                      <Route path="/admin/operations/*" element={<SystemPage />} />
                      <Route path="/system/*" element={<Navigate to="/admin/operations/jobs" replace />} />
                      <Route
                        path="/jobs"
                        element={<Navigate to="/admin/operations/jobs" replace />}
                      />
                      <Route
                        path="/statistics"
                        element={<Navigate to="/admin/operations/statistics" replace />}
                      />
                      <Route
                        path="/settings/backups"
                        element={<Navigate to="/admin/configuration/backups" replace />}
                      />
                      <Route path="/admin/configuration/schedules" element={<SettingsPage tab="schedules" />} />
                      <Route path="/admin/configuration/backups" element={<SettingsPage tab="backups" />} />
                      <Route path="/admin/configuration/integrations/downloader" element={<SettingsPage tab="torrent" />} />
                      <Route path="/admin/configuration/integrations/search" element={<SettingsPage tab="search" />} />
                      <Route path="/admin/configuration/integrations/artwork" element={<SettingsPage tab="artwork" />} />
                      <Route path="/admin/configuration/delivery" element={<SettingsPage tab="notifications" />} />
                      <Route path="/admin/advanced/diagnostics" element={<SettingsPage tab="debug" />} />
                      <Route path="/admin/access/profiles" element={<ProfilesSettingsPage />} />
                      <Route path="/settings" element={<Navigate to="/admin/configuration/schedules" replace />} />
                      {(
                        [
                          "torrent",
                          "search",
                          "notifications",
                          "debug",
                        ] as const
                      ).map((tab) => (
                        <Route
                          key={tab}
                        path={"/settings/" + tab}
                        element={<Navigate to={tab === "torrent" ? "/admin/configuration/integrations/downloader" : tab === "search" ? "/admin/configuration/integrations/search" : tab === "notifications" ? "/admin/configuration/delivery" : tab === "debug" ? "/admin/advanced/diagnostics" : "/account/notifications"} replace />}
                        />
                      ))}
                      <Route
                        path="/settings/scheduling"
                        element={<Navigate to="/admin/configuration/schedules" replace />}
                      />
                      <Route
                        path="/settings/profiles"
                        element={<Navigate to="/admin/access/profiles" replace />}
                      />
                    </Route>
                    <Route
                      path="/account/danger"
                      element={<SettingsPage tab="danger" />}
                    />
                    <Route
                      path="/account"
                      element={<SettingsPage tab="personal" />}
                    />
                    <Route
                      path="/account/interface"
                      element={<SettingsPage tab="interface" />}
                    />
                    <Route
                      path="/account/notifications"
                      element={<SettingsPage tab="bell" />}
                    />
                    <Route
                      path="/account/security"
                      element={<SettingsPage tab="security" />}
                    />
                    <Route path="/profile/danger" element={<Navigate to="/account/danger" replace />} />
                    <Route path="/profile/security" element={<Navigate to="/account/security" replace />} />
                    <Route path="/profile" element={<Navigate to="/account" replace />} />
                    <Route path="/settings/bell" element={<Navigate to="/account/notifications" replace />} />
                    <Route
                      path="/login/*"
                      element={<Navigate to="/calendar" replace />}
                    />
                    <Route
                      path="/"
                      element={<Navigate to="/calendar" replace />}
                    />
                    <Route
                      path="*"
                      element={
                        <div className="page">
                          <h1>{t("errors.pageNotFound")}</h1>
                          <NavLink className="button" to="/calendar">
                            {t("errors.backToCalendar")}
                          </NavLink>
                        </div>
                      }
                    />
                  </Routes>
                </Suspense>
              </main>
              <Credits version={boot.version} />
            </div>
          </div>
        )}
        {add && <AddShow onClose={() => setAdd(false)} />}
        {toast && <Notice toast={toast} dismiss={() => setToast(null)} />}
      </LibraryActionsProvider>
    </AppContext.Provider>
    </LocalizationProvider>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
