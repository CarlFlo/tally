import { Plug, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Busy } from "../lib";

export function ConnectionActions({ testing, disabled, onTest, onReset, provider }: {
  testing: boolean;
  disabled: boolean;
  onTest: () => void;
  onReset?: () => void;
  provider?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="client-actions">
      <button type="button" className="button" disabled={testing || disabled} onClick={onTest}
        aria-label={provider ? t("connection.testProvider", { provider }) : undefined}>
        {testing ? <Busy /> : <Plug size={17} />}
        {t("connection.test")}
      </button>
      {onReset && (
        <button type="button" className="button danger" disabled={testing} onClick={onReset}
          aria-label={provider ? t("connection.resetProvider", { provider }) : undefined}>
          <Trash2 size={17} />
          {t("common.reset")}
        </button>
      )}
    </div>
  );
}
