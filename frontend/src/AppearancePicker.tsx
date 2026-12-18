import { useId } from "react";
import { Check, Laptop, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { usePopover } from "./usePopover";

const themes = [
  { id: "system", Icon: Laptop },
  { id: "light", Icon: Sun },
  { id: "dark", Icon: Moon },
] as const;

export type Theme = (typeof themes)[number]["id"];

type Props = {
  theme?: string;
  saving: boolean;
  onChange: (theme: Theme) => void;
};

export function AppearanceOptions({ theme, saving, onChange, pickerId, onSelect }: Props & {
  pickerId?: string;
  onSelect?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" id={pickerId} aria-label={t("appearance.title")}
      className={pickerId ? "header-dropdown appearance-dropdown" : "theme-options"}>
      {themes.map(({ id, Icon }) => {
        const selected = id === theme;
        return (
          <button type="button" key={id} aria-pressed={selected} disabled={saving}
            onClick={() => {
              onSelect?.();
              if (!selected) onChange(id);
            }}>
            <Icon size={pickerId ? 17 : 21} />
            {t(`appearance.${id}`)}
            {pickerId && selected && <Check size={16} />}
          </button>
        );
      })}
    </div>
  );
}

export function AppearanceDropdown(props: Props) {
  const { t } = useTranslation();
  const pickerId = useId();
  const { open, setOpen, root, trigger } = usePopover();
  const { id, Icon } = themes.find(theme => theme.id === props.theme) ?? themes[0];
  return (
    <div className="header-popover" ref={root}>
      <button ref={trigger} type="button" className="icon-button appearance-trigger"
        aria-label={t("appearance.title")}
        title={`${t("appearance.title")} · ${t(`appearance.${id}`)}`}
        aria-expanded={open} aria-controls={open ? pickerId : undefined}
        onClick={() => setOpen(!open)}>
        <Icon size={21} />
      </button>
      {open && (
        <AppearanceOptions {...props} theme={id} pickerId={pickerId}
          onSelect={() => {
            setOpen(false);
            trigger.current?.focus();
          }} />
      )}
    </div>
  );
}
