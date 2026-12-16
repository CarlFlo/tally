import { Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useApp } from "./lib";

type FieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  newPassword?: boolean;
  error?: string;
};

export function PasswordField({ label, value, onChange, newPassword, error }: FieldProps) {
  const { t } = useTranslation();
  const { boot } = useApp();
  const id = useId();
  const [visible, setVisible] = useState(false);
  const [validated, setValidated] = useState(false);
  const showError = validated && !!error;
  const action = visible ? t("profile.hidePassword") : t("profile.showPassword");
  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        ref={(input) => input?.setCustomValidity(error ?? "")}
        onInvalid={() => setValidated(true)}
        aria-invalid={showError}
        aria-describedby={showError ? id + "-error" : undefined}
        type={visible ? "text" : "password"}
        autoComplete={newPassword ? "new-password" : "current-password"}
        minLength={newPassword ? boot.password_min : undefined}
        maxLength={newPassword ? boot.password_max : undefined}
        required
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          if (!event.target.value) setVisible(false);
        }}
      />
      <button
        type="button"
        className="icon-button"
        aria-label={action}
        aria-description={label}
        aria-controls={id}
        title={action}
        onClick={() => setVisible(!visible)}
      >
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
      {showError && <small id={id + "-error"} role="alert">{error}</small>}
    </div>
  );
}

export function NewPasswordFields({ password, setPassword }: {
  password: string;
  setPassword: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState("");
  return (
    <>
      <PasswordField newPassword label={t("profile.newPassword")} value={password} onChange={setPassword} />
      <PasswordField
        newPassword
        label={t("profile.confirmPassword")}
        value={confirm}
        onChange={setConfirm}
        error={confirm && confirm !== password ? t("profile.passwordMismatch") : undefined}
      />
    </>
  );
}
