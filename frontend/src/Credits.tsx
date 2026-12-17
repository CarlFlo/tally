import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog } from "./lib";

export function Credits({ version }: { version: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <footer className="footer">
        <span>Tally <span className="footer-dot">·</span> {t("brand.tagline")}</span>
        <span className="local-status"><span className="status-dot" />Tally v{version}</span>
        <button className="credits-link" onClick={() => setOpen(true)}>{t("footer.credits")}</button>
      </footer>
      {open && (
        <Dialog title={t("footer.credits")} onClose={() => setOpen(false)} className="credits">
          <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">
            <img src="/tmdb.svg" width="118" alt="TMDB" />
          </a>
          <p>{t("artwork.notice")}</p>
          <p>{t("artwork.title")} · <a href="https://fanart.tv/" target="_blank" rel="noreferrer">Fanart.tv</a></p>
          <p>
            <a href="https://www.tvmaze.com/" target="_blank" rel="noreferrer">TVmaze</a>
            {" · "}<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA</a>
          </p>
        </Dialog>
      )}
    </>
  );
}
