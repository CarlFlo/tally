import { lazy, type ReactElement } from "react";
import { Navigate, Route } from "react-router-dom";
import {
  Activity, Bell, ChartNoAxesCombined, Download, Globe,
  HardDrive, Images, Info, Palette, ScrollText, ShieldCheck, Trash2, UserRound,
  Users, Wrench, type LucideIcon,
} from "lucide-react";
import { AdminRoute } from "./AdminRoute";
import { SettingsLayout } from "./pages/SettingsNavigation";

const SettingsPage = lazy(() => import("./pages/Operations"));
const About = lazy(() => import("./pages/About"));
const Profiles = lazy(() => import("./pages/ProfilesSettings").then(m => ({ default: m.ProfilesSettingsPage })));
const Jobs = lazy(() => import("./pages/Jobs").then(m => ({ default: m.JobsPage })));
const Statistics = lazy(() => import("./pages/Statistics").then(m => ({ default: m.StatisticsPage })));
export const LogsPage = lazy(() => import("./pages/Logs").then(m => ({ default: m.LogsPage })));

export const accountHome = "/account/preferences";
export const settingsHome = "/settings/operations/jobs";
export const settingsLogs = "/settings/operations/logs";

type Destination = {
  path: string;
  label: string;
  icon: LucideIcon;
  element: ReactElement;
  aliases?: string[];
};

export type SettingsGroup = { title?: string; links: Destination[] };

const account: SettingsGroup[] = [{
  links: [
    { path: accountHome, label: "settings.profilePreferences", icon: UserRound,
      element: <SettingsPage tab="personal" />, aliases: ["/account", "/profile"] },
    { path: "/account/interface", label: "settings.interface", icon: Palette,
      element: <SettingsPage tab="interface" /> },
    { path: "/account/notifications", label: "settings.bell", icon: Bell,
      element: <SettingsPage tab="bell" />, aliases: ["/settings/bell"] },
    { path: "/account/security", label: "settings.security", icon: ShieldCheck,
      element: <SettingsPage tab="security" />, aliases: ["/profile/security"] },
    { path: "/account/danger-zone", label: "settings.dangerZone", icon: Trash2,
      element: <SettingsPage tab="danger" />, aliases: ["/account/danger", "/profile/danger"] },
  ],
}];

const deployment: SettingsGroup[] = [
  {
    title: "system.title",
    links: [
      { path: settingsHome, label: "nav.jobs", icon: Activity,
        element: <Jobs />, aliases: [
          "/admin/operations/jobs", "/admin/operations/*", "/system/*", "/jobs",
          "/settings", "/settings/maintenance/schedules", "/admin/configuration/schedules", "/settings/scheduling",
        ] },
      { path: "/settings/operations/statistics", label: "nav.statistics", icon: ChartNoAxesCombined,
        element: <Statistics />, aliases: ["/admin/operations/statistics", "/system/statistics", "/statistics"] },
      { path: settingsLogs, label: "nav.logs", icon: ScrollText,
        element: <LogsPage />, aliases: ["/admin/operations/logs", "/system/logs"] },
    ],
  },
  {
    title: "settings.maintenance",
    links: [
      { path: "/settings/maintenance/backups", label: "settings.backups", icon: HardDrive,
        element: <SettingsPage tab="backups" />, aliases: ["/admin/configuration/backups", "/settings/backups"] },
    ],
  },
  {
    title: "settings.integrations",
    links: [
      { path: "/settings/integrations/torrent-client", label: "settings.torrentClient", icon: Download,
        element: <SettingsPage tab="torrent" />, aliases: ["/admin/configuration/integrations/downloader", "/settings/torrent"] },
      { path: "/settings/integrations/torrent-search", label: "settings.torrentSearch", icon: Globe,
        element: <SettingsPage tab="search" />, aliases: ["/admin/configuration/integrations/search", "/settings/search"] },
      { path: "/settings/integrations/artwork", label: "artwork.title", icon: Images,
        element: <SettingsPage tab="artwork" />, aliases: ["/admin/configuration/integrations/artwork"] },
      { path: "/settings/integrations/notifications", label: "settings.notifications", icon: Bell,
        element: <SettingsPage tab="notifications" />, aliases: ["/admin/configuration/delivery", "/settings/notifications"] },
    ],
  },
  {
    title: "nav.administration",
    links: [
      { path: "/settings/administration/profiles", label: "settings.profiles", icon: Users,
        element: <Profiles />, aliases: ["/admin/access/profiles", "/settings/profiles"] },
      { path: "/settings/administration/debug", label: "settings.debug", icon: Wrench,
        element: <SettingsPage tab="debug" />, aliases: ["/admin/advanced/diagnostics", "/settings/debug"] },
      { path: "/settings/administration/about", label: "about.title", icon: Info,
        element: <About /> },
    ],
  },
];

function routes(scope: "account" | "deployment") {
  const groups = scope === "account" ? account : deployment;
  return groups.flatMap(group => group.links.flatMap(({ path, label, element, aliases }) => [
    <Route key={path} path={path} element={
      <SettingsLayout groups={groups} personal={scope === "account"} label={label}>
        {element}
      </SettingsLayout>
    } />,
    ...(aliases ?? []).map(alias => (
      <Route key={alias} path={alias} element={<Navigate to={path} replace />} />
    )),
  ]));
}

export const settingsRoutes = (
  <>
    {routes("account")}
    <Route element={<AdminRoute />}>{routes("deployment")}</Route>
  </>
);
