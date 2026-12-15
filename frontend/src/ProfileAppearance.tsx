import { useIsMutating, useMutation } from "@tanstack/react-query";
import { Check, Laptop, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useApp } from "./lib";
import { usePopover } from "./usePopover";
import { useProfilePreference } from "./useProfilePreference";

const themes = [
  { id: "system", Icon: Laptop },
  { id: "light", Icon: Sun },
  { id: "dark", Icon: Moon },
] as const;

export function ProfileAppearance({ onSelect }: { onSelect?: () => void }) {
  const { t } = useTranslation();
  const { boot } = useApp();
  const dropdown = !!onSelect;
  const save = useProfilePreference({ showConfirmation: !dropdown });
  const mutationKey = ["profile-theme", boot.profile!.id];
  const { mutate } = useMutation({ mutationKey, mutationFn: save });
  const saving = useIsMutating({ mutationKey }) > 0;
  return (
    <div
      role="group"
      id={dropdown ? "appearance-picker" : undefined}
      aria-label={t("appearance.title")}
      className={dropdown ? "header-dropdown appearance-dropdown" : "theme-options"}
    >
      {themes.map(({ id, Icon }) => {
        const selected = boot.preferences.theme === id;
        return (
          <button
            type="button"
            key={id}
            aria-pressed={selected}
            disabled={saving}
            onClick={() => {
              onSelect?.();
              if (!selected) mutate({ theme: id });
            }}
          >
            <Icon size={dropdown ? 17 : 21} />
            {t(`appearance.${id}`)}
            {dropdown && selected && <Check size={16} />}
          </button>
        );
      })}
    </div>
  );
}

export function HeaderAppearance() {
  const { t } = useTranslation();
  const { boot } = useApp();
  const { open, setOpen, root, trigger } = usePopover();
  const { id, Icon } =
    themes.find((theme) => theme.id === boot.preferences.theme) ?? themes[0];
  return (
    <div className="header-popover" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="icon-button appearance-trigger"
        aria-label={t("appearance.title")}
        title={`${t("appearance.title")} · ${t(`appearance.${id}`)}`}
        aria-expanded={open}
        aria-controls={open ? "appearance-picker" : undefined}
        onClick={() => setOpen(!open)}
      >
        <Icon size={21} />
      </button>
      {open && (
        <ProfileAppearance
          onSelect={() => {
            setOpen(false);
            trigger.current?.focus();
          }}
        />
      )}
    </div>
  );
}
