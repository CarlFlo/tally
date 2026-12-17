import { Check, ChevronDown, ListFilter } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { usePopover } from "../usePopover";

const options = ["all", "unwatched", "watched"] as const;

export function CalendarFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const { open, setOpen, root, trigger } = usePopover();
  const active = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (open) active.current?.focus();
  }, [open]);
  const selected = t(`calendar.${value === "all" ? "allEpisodes" : value}`);

  return (
    <div className="calendar-filter-menu" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="calendar-filter-trigger"
        data-filtered={value !== "all"}
        aria-label={selected}
        title={selected}
        aria-haspopup="listbox"
        aria-expanded={open}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        onClick={() => setOpen(!open)}
      >
        <ListFilter size={15} />
        <span>{selected}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div
          className="calendar-filter-options"
          role="listbox"
          aria-label={t("calendar.filter")}
          onKeyDown={(event) => {
            const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
            const index = buttons.findIndex((button) => button === event.target);
            if (event.key === "ArrowDown") buttons[(index + 1) % buttons.length].focus();
            else if (event.key === "ArrowUp") buttons[(index + buttons.length - 1) % buttons.length].focus();
            else if (event.key === "Home") buttons[0].focus();
            else if (event.key === "End") buttons[buttons.length - 1].focus();
            else return;
            event.preventDefault();
          }}
        >
          {options.map((key) => (
            <button
              key={key}
              ref={value === key ? active : undefined}
              tabIndex={value === key ? 0 : -1}
              type="button"
              role="option"
              aria-selected={value === key}
              onClick={() => {
                onChange(key);
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <span>{t(`calendar.${key === "all" ? "allEpisodes" : key}`)}</span>
              {value === key && <Check size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
