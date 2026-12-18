import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AppearanceDropdown, type Theme } from "./AppearancePicker";
import { api, type Boot } from "./lib";
import { queryKeys } from "./queryKeys";

export function LoginAppearance({ boot }: { boot: Boot }) {
  const cache = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(theme: Theme) {
    setSaving(true);
    setError("");
    try {
      await api("/browser/preferences", "PATCH", { theme });
      cache.setQueryData<Boot>(queryKeys.bootstrap(), (old) =>
        old ? { ...old, browser_theme: theme } : old,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="login-appearance">
      <AppearanceDropdown theme={boot.browser_theme} saving={saving} onChange={save} />
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
