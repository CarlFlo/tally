import { PanelLeft } from "lucide-react";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useLocation } from "react-router-dom";
import { Busy, Dialog, useApp } from "../lib";
import { Credits } from "../Credits";
import { PageHeader } from "../PageHeader";
import type { SettingsGroup } from "../settingsRoutes";
import { useBreakpoint } from "../useBreakpoint";

export function SettingsLayout({ groups, personal, label, children }: {
  groups: SettingsGroup[];
  personal: boolean;
  label: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { boot } = useApp();
  const narrow = useBreakpoint("(max-width: 1020px)");
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.key, narrow]);

  const title = t(personal ? "settings.myProfile" : "settings.title");
  const navigation = (
    <nav className="settings-tabs" aria-label={t(personal ? "settings.personalNav" : "settings.deploymentNav")}>
      {groups.map(({ title, links }) => (
        <div key={title ?? "account"} role={title ? "group" : undefined} aria-label={title && t(title)}>
          {title && <span className="settings-group-title" aria-hidden>{t(title)}</span>}
          {links.map(({ path, label, icon: Icon }) => (
            <NavLink key={path} to={path} end>
              <Icon size={17} aria-hidden />
              {t(label)}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="page settings-page">
      <PageHeader title={title}
        description={(!personal || !boot.profile?.is_admin) && <Credits version={boot.version} />}
        leading={narrow && (
          <button type="button" className="icon-button settings-menu-button"
            aria-label={t("accessibility.openNavigation")} aria-expanded={open}
            aria-haspopup="dialog" onClick={() => setOpen(true)}>
            <PanelLeft size={20} />
          </button>
        )} />
      {narrow ? open && (
        <Dialog drawer className="settings-drawer" title={title} onClose={() => setOpen(false)}>
          {navigation}
        </Dialog>
      ) : navigation}
      <section className="settings-content" aria-labelledby="settings-section">
        <h2 id="settings-section">{t(label)}</h2>
        <Suspense fallback={<Busy />}>{children}</Suspense>
      </section>
    </div>
  );
}
