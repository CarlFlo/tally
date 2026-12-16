import { Activity, Bell, CalendarClock, ChartNoAxesCombined, Download, Globe, HardDrive, Images, Palette, ScrollText, ShieldCheck, Trash2, UserRound, Users, Wrench } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";
import { PageHeader } from "../PageHeader";

const personalLinks = [
  { path: "/account", label: "settings.profilePreferences", icon: UserRound },
  { path: "/account/interface", label: "settings.interface", icon: Palette },
  { path: "/account/notifications", label: "settings.bell", icon: Bell },
  { path: "/account/security", label: "settings.security", icon: ShieldCheck },
  { path: "/account/danger", label: "settings.dangerZone", icon: Trash2 },
];

const adminGroups = [
  {
    title: "system.title",
    links: [
      { path: "/admin/operations/jobs", label: "nav.jobs", icon: Activity },
      { path: "/admin/operations/statistics", label: "nav.statistics", icon: ChartNoAxesCombined },
      { path: "/admin/operations/logs", label: "nav.logs", icon: ScrollText },
    ],
  },
  {
    title: "settings.maintenance",
    links: [
      { path: "/admin/configuration/schedules", label: "settings.schedules", icon: CalendarClock },
      { path: "/admin/configuration/backups", label: "settings.backups", icon: HardDrive },
    ],
  },
  {
    title: "settings.integrations",
    links: [
      { path: "/admin/configuration/integrations/downloader", label: "settings.torrentClient", icon: Download },
      { path: "/admin/configuration/integrations/search", label: "settings.torrentSearch", icon: Globe },
      { path: "/admin/configuration/integrations/artwork", label: "artwork.title", icon: Images },
      { path: "/admin/configuration/delivery", label: "settings.notifications", icon: Bell },
    ],
  },
  {
    title: "nav.administration",
    links: [
      { path: "/admin/access/profiles", label: "settings.profiles", icon: Users },
      { path: "/admin/advanced/diagnostics", label: "settings.debug", icon: Wrench },
    ],
  },
];

function SettingsLinks({ links }: { links: typeof personalLinks }) {
  const { t } = useTranslation();
  return links.map(({ path, label, icon: Icon }) => (
    <NavLink key={path} to={path} end>
      <Icon size={16} aria-hidden />
      {t(label)}
    </NavLink>
  ));
}

export function SettingsNavigation({ scope }: {
  scope: "account" | "deployment" | "operations";
}) {
  const { t } = useTranslation();
  const operations = scope === "operations";
  if (scope === "account") {
    return (
      <>
        <PageHeader title={t("settings.myProfile")} description={t("settings.personalDescription")} />
        <nav className="settings-tabs" aria-label={t("settings.personalNav")}>
          <SettingsLinks links={personalLinks} />
        </nav>
      </>
    );
  }
  return (
    <>
      <PageHeader
        title={operations ? t("system.title") : t("settings.title")}
        description={operations ? t("system.description") : t("settings.sharedDescription")}
      />
      <nav
        className="settings-tabs system-tabs admin-navigation"
        aria-label={operations ? t("system.sections") : t("settings.deploymentNav")}
      >
        {adminGroups.map(({ title, links }) => (
          <div key={title} role="group" aria-label={t(title)}>
            <span className="admin-group-title" aria-hidden>{t(title)}</span>
            <SettingsLinks links={links} />
          </div>
        ))}
      </nav>
    </>
  );
}
