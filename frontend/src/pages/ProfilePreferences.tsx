import { useQueryClient } from "@tanstack/react-query";
import { Check, Laptop, Moon, Sun } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { dateTimeFormatter, displayLocale } from "../dateFormatting";
import { useLocalization } from "../i18n";
import { api, Avatar, useApp } from "../lib";
import { isValidHexColor, normalizeHexColor } from "../ProfileCreateAvatar";
import { invalidateResources } from "../queryInvalidation";
import { UnsavedChangesBar, useUnsavedChangesWarning } from "../UnsavedChangesBar";
import "../unsaved-changes.css";

const timeZones = Intl.supportedValuesOf("timeZone");

export function ProfilePreferences() {
  const { t, i18n } = useTranslation();
  const { locales } = useLocalization();
  const { boot, notify } = useApp();
  const cache = useQueryClient();
  const [name, setName] = useState(boot.profile!.display_name);
  const [locale, setLocale] = useState(boot.profile!.locale || "en");
  const [avatar, setAvatar] = useState(boot.profile!.avatar);
  const [customColor, setCustomColor] = useState(
    isValidHexColor(boot.profile!.avatar) ? boot.profile!.avatar : "",
  );
  const [busy, setBusy] = useState(false);
  const savedProfile = {
    name: boot.profile!.display_name,
    avatar: boot.profile!.avatar,
    locale: boot.profile!.locale || "en",
  };
  const profileHasChanges =
    name !== savedProfile.name ||
    (customColor || avatar) !== savedProfile.avatar ||
    locale !== savedProfile.locale;
  useUnsavedChangesWarning(
    profileHasChanges,
    busy,
    t("common.unsavedNavigation", { defaultValue: "You have unsaved changes. Leave this page without saving?" }),
  );
  useEffect(() => {
    setLocale(boot.profile!.locale || "en");
  }, [boot.profile!.locale]);
  async function prefs(key: string, value: any) {
    try {
      await api("/preferences", "PATCH", { [key]: value });
      await invalidateResources(cache, ["bootstrap"]);
      notify(t("settings.preferenceSaved"));
    } catch (e) {
      notify((e as Error).message, true);
    }
  }
  async function saveProfile(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    try {
      await api("/profile", "PATCH", {
        name,
        avatar: customColor || (avatar.endsWith(".png") ? "" : avatar),
        locale,
      });
      await invalidateResources(cache, ["bootstrap"]);
      notify(t("settings.profileUpdated"));
    } catch (e) {
      setLocale(boot.profile!.locale || "en");
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="settings-columns">
      <section className="panel settings-card">
        <h3>
          {t("settings.yourProfile")}
          {!!boot.profile!.is_admin && <> · {t("settings.adminAccount")}</>}
        </h3>
        <p className="muted">{t("settings.profileHelp")}</p>
        <form onSubmit={saveProfile}>
          <div className="profile-editor">
            <Avatar
              profile={{
                ...boot.profile!,
                avatar: customColor || avatar,
                display_name: name || "?",
              }}
              large
            />
            <div className="avatar-options">
              {["violet", "mint", "amber", "rose", "blue", "peach"].map(
                (color) => (
                  <button
                    key={color}
                    className={
                      "avatar-option avatar-" +
                      color +
                      (!customColor && avatar === color ? " selected" : "")
                    }
                    type="button"
                    aria-label={t("accessibility.avatar", { color })}
                    onClick={() => {
                      setAvatar(color);
                      setCustomColor("");
                    }}
                  >
                    {!customColor && avatar === color && <Check size={17} />}
                  </button>
                ),
              )}
              <label className="avatar-upload">
                {t("settings.uploadImage")}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    if (!e.target.files?.[0]) return;
                    const form = new FormData();
                    form.set("avatar", e.target.files[0]);
                    try {
                      const response = await api(
                        "/profile/avatar",
                        "POST",
                        form,
                      );
                      setAvatar(response.avatar);
                      setCustomColor("");
                      await invalidateResources(cache, ["bootstrap"]);
                      notify(t("settings.avatarUpdated"));
                    } catch (e) {
                      notify((e as Error).message, true);
                    }
                  }}
                />
              </label>
            </div>
          </div>
          <label>
            {t("profile.customAvatarColor")}
            <input
              value={customColor}
              pattern="#[0-9A-Fa-f]{6}"
              maxLength={7}
              placeholder="#4F46E5"
              spellCheck={false}
              onChange={(e) => setCustomColor(normalizeHexColor(e.target.value))}
            />
            <small className="muted">{t("profile.customAvatarHelp")}</small>
          </label>
          <label>
            {t("profile.displayName")}
            <input
              maxLength={80}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            {t("profile.language")}
            <select
              aria-label={t("profile.language")}
              value={locale}
              onChange={(event) => setLocale(event.target.value)}
            >
              {!locales.some((item) => item.locale === locale) && (
                <option value={locale} disabled>
                  {locale} — {t("common.unavailable")}
                </option>
              )}
              {locales.map((item) => (
                <option
                  key={item.locale}
                  value={item.locale}
                  disabled={!item.valid}
                >
                  {item.name}{item.valid ? "" : ` — ${t("common.unavailable")}`}
                </option>
              ))}
            </select>
            <small className="muted">{t("profile.languageHelp")}</small>
            {locales
              .filter((item) => !item.valid)
              .map((item) => (
                <small className="muted" key={item.locale}>
                  {item.name}: {item.error_code ? t(item.error_code, { defaultValue: item.error }) : item.error || t("profile.localeUnavailable")}
                </small>
              ))}
            {!locales.some((item) => item.locale === locale) && (
              <small className="muted">
                {locale}: {t("language.missingFile")}
              </small>
            )}
          </label>
        </form>
        <UnsavedChangesBar
          hasChanges={profileHasChanges}
          busy={busy}
          onRevert={() => {
            setName(savedProfile.name);
            setAvatar(savedProfile.avatar);
            setCustomColor(isValidHexColor(savedProfile.avatar) ? savedProfile.avatar : "");
            setLocale(savedProfile.locale);
          }}
          onSave={() => void saveProfile()}
          statusLabel={t("common.unsavedChanges", { defaultValue: "Unsaved changes" })}
          revertLabel={t("common.revertChanges", { defaultValue: "Revert changes" })}
          saveLabel={t("settings.saveProfile")}
        />
      </section>
      <section className="panel settings-card">
        <h3>{t("settings.comfort")}</h3>
        <p className="muted">{t("settings.comfortHelp")}</p>
        <label>{t("appearance.title")}</label>
        <div className="theme-options">
          {[
            { id: "system", icon: <Laptop size={21} />, label: t("appearance.system") },
            { id: "light", icon: <Sun size={21} />, label: t("appearance.light") },
            { id: "dark", icon: <Moon size={21} />, label: t("appearance.dark") },
          ].map((t) => (
            <button
              key={t.id}
              className={boot.preferences.theme === t.id ? "selected" : ""}
              onClick={() => prefs("theme", t.id)}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
        <label>
          {t("settings.timezone")}
          <input
            key={boot.preferences.timezone}
            defaultValue={boot.preferences.timezone}
            list="timezones"
            onBlur={(e) => {
              if (e.target.value !== boot.preferences.timezone)
                void prefs("timezone", e.target.value);
            }}
          />
          <datalist id="timezones">
            {timeZones.map((tz) => (
              <option key={tz} value={tz} />
            ))}
          </datalist>
        </label>
        <button
          className="text-button"
          onClick={() =>
            prefs(
              "timezone",
              Intl.DateTimeFormat().resolvedOptions().timeZone,
            )
          }
        >
          {t("settings.useBrowserTimezone")}
        </button>
        <div className="two-fields">
          <label>
            {t("settings.weekStarts")}
            <select
              value={boot.preferences.week_start}
              onChange={(e) => prefs("week_start", Number(e.target.value))}
            >
              <option value={1}>{t("settings.monday")}</option>
              <option value={0}>{t("settings.sunday")}</option>
            </select>
          </label>
          <label>
            {t("settings.timeFormat")}
            <select
              value={boot.preferences.time_format}
              onChange={(e) => prefs("time_format", e.target.value)}
            >
              <option value="24h">{t("settings.hour24")}</option>
              <option value="12h">{t("settings.hour12")}</option>
            </select>
          </label>
        </div>
        <label>
          {t("settings.dateFormat")}
          <select
            value={boot.preferences.date_format}
            onChange={(e) => prefs("date_format", e.target.value)}
          >
            <option value="d MMM yyyy">
              {dateTimeFormatter(displayLocale(i18n.resolvedLanguage), {
                day: "numeric",
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              }).format(new Date("2026-09-11T12:00:00Z"))}
            </option>
            <option value="yyyy-MM-dd">2026-09-11</option>
            <option value="MM/dd/yyyy">09/11/2026</option>
          </select>
        </label>
      </section>
    </div>
  );
}
