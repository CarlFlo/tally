import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, imageURL } from "../lib";
import { queryKeys } from "../queryKeys";

type ImageInfo = { url: string; width: number; height: number; context?: string };
type Backdrop = {
  artwork: ImageInfo | null;
  fallback?: "tmdb" | "fanart";
  next: number;
};

export function CalendarBackdrop({ profile }: { profile: string }) {
  const key = "tally.calendar.backdrop." + profile;
  // Keep the same position throughout this visit, including live refetches.
  const start = useMemo(() => {
    try {
      const saved = Number(sessionStorage.getItem(key));
      return Number.isInteger(saved) && saved >= 0 && saved <= 0xffffffff ? saved : 0;
    } catch {
      return Math.floor(Math.random() * 0x100000000);
    }
  }, [key]);
  const [retry, setRetry] = useState<Backdrop | null>(null);
  const position = retry ? retry.next - 1 : start;
  const fallback = retry?.fallback;
  const { data, isError } = useQuery<Backdrop>({
    queryKey: [...queryKeys.calendarBackdrop(profile, position), fallback],
    queryFn: ({ signal }) => api(`/calendar/backdrop?start=${position}${fallback ? "&fallback=" + fallback : ""}`, "GET", undefined, signal),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  useEffect(() => {
    if (!data) return;
    try {
      sessionStorage.setItem(key, String(data.next));
    } catch {
      // Storage is optional. Restricted tabs choose a random start instead.
    }
  }, [data, key]);

  const artwork = isError ? null : data?.artwork;
  if (!artwork) return null;
  function tryAlternate() {
    if (!retry && data?.fallback) setRetry(data);
  }
  return (
    <div className="calendar-scenery" aria-hidden="true">
      <div className="calendar-scenery-viewport">
        <img
          key={artwork.url}
          className="calendar-backdrop"
          alt=""
          draggable={false}
          width={artwork.width}
          height={artwork.height}
          fetchPriority="low"
          decoding="async"
          src={imageURL(artwork.url, artwork.context)}
          onError={tryAlternate}
          onLoad={({ currentTarget: img }) => {
            if (img.naturalWidth === artwork.width && img.naturalHeight === artwork.height)
              img.classList.add("ready");
            else tryAlternate();
          }}
        />
      </div>
    </div>
  );
}
