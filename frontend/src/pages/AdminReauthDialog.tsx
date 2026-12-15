import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Busy, Dialog, useApp } from "../lib";

export function AdminReauthDialog({
  title,
  onClose,
  onConfirm,
}: {
  title: string;
  onClose: () => void;
  onConfirm: (password: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const { notify } = useApp();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            await onConfirm(password);
          } catch (error) {
            notify((error as Error).message, true);
            setBusy(false);
          }
        }}
      >
        <p className="muted">{t("admin.reauth")}</p>
        <label>
          {t("admin.yourPassword")}
          <input
            data-autofocus
            required
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <button type="button" className="button" onClick={onClose}>{t("common.cancel")}</button>
          <button className="button danger" disabled={busy}>
            {busy && <Busy />}{t("common.confirm")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
