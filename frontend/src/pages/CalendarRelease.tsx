import { Check, Download, Star } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { releaseLabel, type Release } from "../calendarReleases";
import { Poster, timeLabel, type Prefs } from "../lib";
import { released } from "../releaseTime";

export function ReleaseIcons({ watched, downloaded }: { watched: boolean; downloaded: boolean }) {
  const { t } = useTranslation();
  return (
    <span className="calendar-state-icons">
      {downloaded && <Download size={13} aria-label={t("calendar.downloaded")} />}
      {watched && <Check size={14} aria-label={t("calendar.watched")} />}
    </span>
  );
}

type CardProps = {
  release: Release;
  prefs: Prefs;
  now: number;
  select: (release: Release) => void;
  horizon?: boolean;
  children?: ReactNode;
};

export function CalendarRelease({ release, prefs, now, select, horizon, children }: CardProps) {
  const { t } = useTranslation();
  const { episodes, watched, downloaded } = release;
  const first = episodes[0];
  const count = episodes.length;
  const complete = watched === count;
  const state = complete ? "completed" : released(first, prefs.timezone, now) ? "aired" : "";
  const time = timeLabel(first, prefs);
  const label = releaseLabel(episodes);
  const progress = count > 1 && watched > 0 && !complete
    ? t("library.watchedProgress", { watched, total: count })
    : "";
  const anchor = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState(false);
  const id = useId();
  const timer = useRef<number>(undefined);
  function close() {
    window.clearTimeout(timer.current);
    setPreview(false);
  }
  function delay(show: boolean) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPreview(show), show ? 350 : 120);
  }
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <>
      <button
        ref={anchor}
        type="button"
        className={`${horizon ? "upcoming-card" : "calendar-episode"} ${state}`}
        aria-describedby={preview ? id : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") delay(true);
        }}
        onPointerLeave={() => delay(false)}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) setPreview(true);
        }}
        onBlur={close}
        onClick={() => {
          close();
          select(release);
        }}
      >
        {horizon && <Poster showId={first.show_id} image={first.show_image} name={first.show_name} />}
        <span className="release-body">
          <strong>
            {!!first.favorite && (
              <Star className="calendar-favorite" size={12} fill="currentColor" aria-label={t("calendar.favorite")} />
            )}
            {first.show_name}
          </strong>
          <small className="release-codes">
            <span className="release-label">{label}</span>
            <ReleaseIcons watched={complete} downloaded={downloaded === count} />
          </small>
          {count > 1 && <small className="release-count">{progress || t("calendar.episodes", { count })}</small>}
          <small className="release-time">{time}</small>
          {children}
        </span>
      </button>
      {preview && anchor.current && (
        <ReleasePreview
          id={id}
          anchor={anchor.current}
          close={close}
          keepOpen={() => window.clearTimeout(timer.current)}
          leave={() => delay(false)}
        >
          <Poster showId={first.show_id} image={first.show_image} name={first.show_name} />
          <div>
            <strong>{first.show_name}</strong>
            <p>{count === 1 ? first.name : t("calendar.episodes", { count })}</p>
            <p>{label}</p>
            <p>{[first.network, time, count === 1 && first.runtime > 0 &&
              `${first.runtime} ${t("common.minuteShort")}`].filter(Boolean).join(" · ")}</p>
            {progress && <p>{progress}</p>}
          </div>
        </ReleasePreview>
      )}
    </>
  );
}

function ReleasePreview({ id, anchor, close, keepOpen, leave, children }: {
  id: string;
  anchor: HTMLButtonElement;
  close: () => void;
  keepOpen: () => void;
  leave: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = panel.current!;
    const box = anchor.getBoundingClientRect();
    const gap = 8;
    const left = Math.min(box.left, document.documentElement.clientWidth - node.offsetWidth - gap);
    const above = box.top - node.offsetHeight - gap;
    node.style.left = Math.max(gap, left) + "px";
    const below = Math.min(box.bottom + gap, window.innerHeight - node.offsetHeight - gap);
    node.style.top = Math.max(gap, above >= gap ? above : below) + "px";
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("keydown", escape);
    document.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [anchor, close]);
  return createPortal(
    <div className="release-preview" role="tooltip" ref={panel} id={id}
      onPointerEnter={keepOpen} onPointerLeave={leave}>
      {children}
    </div>,
    document.body,
  );
}
