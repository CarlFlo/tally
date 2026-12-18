import { useTranslation } from "react-i18next";
import { Logo } from "../Logo";
import { useApp } from "../lib";
import "./about.css";

export default function About() {
  const { t } = useTranslation();
  const { boot } = useApp();
  return (
    <div className="panel settings-card about-tally">
      <div className="about-brand">
        <Logo />
        <span className="badge">{t("about.version", { version: boot.version })}</span>
      </div>
      <p className="muted">{t("about.description")}</p>
      <h3>{t("footer.credits")}</h3>
      <div className="about-source">
        <a href="https://www.tvmaze.com/" target="_blank" rel="noreferrer">TVmaze</a>
        <span>{t("about.tvmaze")} · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA</a></span>
      </div>
      <div className="about-source">
        <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">
          <img src="/tmdb.svg" width="108" alt="TMDB" />
        </a>
        <span>{t("artwork.notice")}</span>
      </div>
      <div className="about-source">
        <a href="https://fanart.tv/" target="_blank" rel="noreferrer">Fanart.tv</a>
        <span>{t("about.fanart")}</span>
      </div>
    </div>
  );
}
