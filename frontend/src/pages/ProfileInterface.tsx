import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useApp } from "../lib";
import { ProfileAppearance } from "../ProfileAppearance";
import { useProfilePreference } from "../useProfilePreference";

export function ProfileInterface() {
  const { t } = useTranslation();
  const { boot } = useApp();
  const save = useProfilePreference();
  const backdrop = useMutation({ mutationFn: save });
  return (
    <section className="panel settings-card interface-settings">
      <h3>{t("appearance.title")}</h3>
      <ProfileAppearance />
      <div className="backdrop-setting">
        <label className="toggle-setting">
          <input
            type="checkbox"
            checked={boot.preferences.calendar_backdrop}
            disabled={backdrop.isPending}
            aria-describedby="calendar-backdrop-help"
            onChange={(event) => backdrop.mutate({ calendar_backdrop: event.target.checked })}
          />
          {t("appearance.calendarBackdrop")}
        </label>
        <p id="calendar-backdrop-help" className="muted small-text">
          {t("appearance.calendarBackdropHelp")}
        </p>
      </div>
    </section>
  );
}
