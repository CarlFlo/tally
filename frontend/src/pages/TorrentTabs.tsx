import { Bot, History, Search } from "lucide-react";
import { Suspense } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../PageHeader";
import { Handoff } from "../Loading";
import { useApp } from "../lib";

export function TorrentLoading() {
  return (
    <Handoff pending className="panel torrent-loading">
      <div aria-hidden="true">
        <span className="skeleton-line" />
        <span className="skeleton-line" />
      </div>
    </Handoff>
  );
}

export function TorrentLayout() {
  const { t } = useTranslation();
  return (
    <div className="page torrent-page">
      <PageHeader title={t("search.title")} description={t("search.description")} />
      <TorrentTabs />
      <Suspense fallback={<TorrentLoading />}>
        <Outlet />
      </Suspense>
    </div>
  );
}

function TorrentTabs() {
  const { t } = useTranslation();
  const { boot } = useApp();
  return (
    <nav className="torrent-tabs" aria-label={t("torrentAutomation.sections", { defaultValue: "Torrent search sections" })}>
      <NavLink to="/search" end>
        <Search size={17} />
        {t("torrentAutomation.searchTab", { defaultValue: "Search" })}
      </NavLink>
      {!!boot.profile?.is_admin && (
        <NavLink to="/search/automation">
          <Bot size={17} />
          {t("torrentAutomation.automationTab", { defaultValue: "Automation" })}
        </NavLink>
      )}
      <NavLink to="/search/runs">
        <History size={17} />
        {t("torrentAutomation.previousRunsTab", { defaultValue: "Previous Runs" })}
      </NavLink>
    </nav>
  );
}
