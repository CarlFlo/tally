import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

type Props = {
  label: string;
  value: string;
  exclude: boolean;
  onChange: (value: string) => void;
  onExclude: (exclude: boolean) => void;
  children: ReactNode;
};

export function HistoryResultFilter({ label, value, exclude, onChange, onExclude, children }: Props) {
  const { t } = useTranslation();
  return (
    <div className="history-result-filter" role="group" aria-label={label}>
      <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
        <option value="all">{t("jobs.allResults")}</option>
        {children}
      </select>
      <button
        type="button"
        className={"filter-not-toggle" + (exclude ? " active" : "")}
        aria-label={t("jobs.filterResultNot")}
        aria-pressed={exclude}
        disabled={value === "all"}
        onClick={() => onExclude(!exclude)}
      >
        {t("jobs.not")}
      </button>
    </div>
  );
}
