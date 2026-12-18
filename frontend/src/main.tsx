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
import { LogsPage, settingsLogs, settingsRoutes } from "./settingsRoutes";
import { TorrentLayout } from "./pages/TorrentTabs";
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
    : location.pathname.startsWith("/settings")
      ? t("nav.settings")
      : location.pathname.startsWith("/account")
        ? t("nav.profile")
        : location.pathname === "/logs"
          ? t("nav.logs")
          : t("nav.login");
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
                      element={boot.torrent_search_enabled ? <TorrentLayout /> : <Navigate to="/calendar" replace />}
                    >
                      <Route index element={<SearchPage />} />
                      <Route
                        path="automation"
                        element={boot.profile.is_admin ? <TorrentAutomationPage /> : <Navigate to="/search" replace />}
                      />
                      <Route path="runs" element={<PreviousTorrentRunsPage />} />
                    </Route>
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
                          <Navigate to={settingsLogs} replace />
                        ) : (
                          <LogsPage personal />
                        )
                      }
                    />
                    {settingsRoutes}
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
