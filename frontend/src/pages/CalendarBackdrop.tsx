import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMatch } from "react-router-dom";
import { api, imageURL } from "../lib";
import { queryKeys } from "../queryKeys";

type ImageInfo = { url: string; width: number; height: number; context?: string };
type Backdrop = {
  artwork: ImageInfo | null;
  alternate?: ImageInfo;
  next: number;
};

export function CalendarBackdrop({ profile }: { profile: string }) {
  const active = !!useMatch("/calendar");
  const key = "tally.calendar.backdrop." + profile;
  // Keep the same position throughout this visit, including live refetches.
  const start = useMemo(() => {
    if (!active) return null;
    try {
      const saved = Number(sessionStorage.getItem(key));
      return Number.isInteger(saved) && saved >= 0 && saved <= 0xffffffff ? saved : 0;
    } catch {
      return Math.floor(Math.random() * 0x100000000);
    }
  }, [active, key]);
  const { data, isError } = useQuery<Backdrop>({
    enabled: active,
    queryKey: queryKeys.calendarBackdrop(profile, start),
    queryFn: ({ signal }) => api("/calendar/backdrop?start=" + start, "GET", undefined, signal),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  useEffect(() => {
    if (!active || !data) return;
    try {
      sessionStorage.setItem(key, String(data.next));
    } catch {
      // Storage is optional. Restricted tabs choose a random start instead.
    }
  }, [active, data, key]);

  // The layer lives outside the route so leaving Calendar can fade the image
  // without delaying navigation. A new profile gets a fresh layer immediately.
  const [failed, setFailed] = useState<ImageInfo | null>(null);
  const candidate = failed && failed === data?.artwork ? data.alternate : data?.artwork;
  const next = active && !isError ? candidate ?? null : null;
  const [artwork, setArtwork] = useState<ImageInfo | null>(null);
  const image = useRef<HTMLImageElement>(null);
  const leaving = artwork !== next;
  useLayoutEffect(() => {
    if (!leaving) return;
    const fades = image.current?.getAnimations().filter(
      animation => animation instanceof CSSTransition && animation.transitionProperty === "opacity",
    ) ?? [];
    if (!fades.length) {
      // No previous image, or reduced motion is enabled.
      setArtwork(next);
      return;
    }
    let cancelled = false;
    void Promise.allSettled(fades.map((fade) => fade.finished)).then(() => {
      if (!cancelled) setArtwork(next);
    });
    return () => { cancelled = true; };
  }, [leaving, next]);

  if (!artwork) return null;
  return (
    <div className="calendar-scenery" aria-hidden="true">
      <div className="calendar-scenery-viewport">
        <img
          ref={image}
          key={artwork.url}
          className="calendar-backdrop"
          data-leaving={leaving || undefined}
          alt=""
          draggable={false}
          width={artwork.width}
          height={artwork.height}
          fetchPriority="low"
          decoding="async"
          src={imageURL(artwork.url, artwork.context)}
          onError={() => {
            if (data?.alternate && artwork === data.artwork) setFailed(artwork);
          }}
          onLoad={({ currentTarget: img }) => {
            if (img.naturalWidth === artwork.width && img.naturalHeight === artwork.height)
              img.classList.add("ready");
            else if (data?.alternate && artwork === data.artwork) setFailed(artwork);
          }}
        />
      </div>
    </div>
  );
}
