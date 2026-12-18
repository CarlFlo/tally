import { useIsMutating, useMutation } from "@tanstack/react-query";
import { AppearanceDropdown, AppearanceOptions, type Theme } from "./AppearancePicker";
import { useApp } from "./lib";
import { useProfilePreference } from "./useProfilePreference";

function useProfileAppearance(showConfirmation: boolean) {
  const { boot } = useApp();
  const save = useProfilePreference({ showConfirmation });
  const mutationKey = ["profile-theme", boot.profile!.id];
  const { mutate } = useMutation({ mutationKey, mutationFn: save });
  const saving = useIsMutating({ mutationKey }) > 0;
  return { theme: boot.preferences.theme, saving, onChange: (theme: Theme) => mutate({ theme }) };
}

export function ProfileAppearance() {
  return <AppearanceOptions {...useProfileAppearance(true)} />;
}

export function HeaderAppearance() {
  return <AppearanceDropdown {...useProfileAppearance(false)} />;
}
