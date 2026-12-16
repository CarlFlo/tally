import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api, useApp, type Prefs } from "./lib";
import { invalidateResources } from "./queryInvalidation";

export function useProfilePreference({ showConfirmation = true } = {}) {
  const { t } = useTranslation();
  const { notify } = useApp();
  const cache = useQueryClient();
  return async function save(change: Partial<Prefs>) {
    try {
      await api("/preferences", "PATCH", change);
      await invalidateResources(cache, ["bootstrap"]);
      if (showConfirmation) notify(t("settings.preferenceSaved"));
    } catch (error) {
      notify((error as Error).message, true);
    }
  };
}
