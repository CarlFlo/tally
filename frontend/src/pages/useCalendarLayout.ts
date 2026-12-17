import { useEffect, useState } from "react";

function useBreakpoint(query: string) {
  const [media] = useState(() => window.matchMedia(query));
  const [matches, setMatches] = useState(media.matches);
  useEffect(() => {
    const update = () => setMatches(media.matches);
    media.addEventListener("change", update);
    update();
    return () => media.removeEventListener("change", update);
  }, [media]);
  return matches;
}

// These choices depend on available screen space and stay on this device.
function useViewChoice(key: string, fallback: boolean) {
  const [choice, setChoice] = useState<boolean | undefined>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved !== null) return saved === "true";
    } catch { /* Storage is optional. */ }
  });
  const value = choice ?? fallback;
  return [value, () => {
    setChoice(!value);
    try {
      localStorage.setItem(key, String(!value));
    } catch { /* Keep the in-memory choice. */ }
  }] as const;
}

export function useCalendarLayout(profile: string) {
  const narrow = useBreakpoint("(max-width: 1020px)");
  const wide = useBreakpoint("(min-width: 1400px)");
  const phone = useBreakpoint("(max-width: 600px)");
  const [pinned, togglePin] = useViewChoice("tally-horizon-" + profile, wide);
  const [compact, toggleCompact] = useViewChoice("tally-compact-" + profile, false);
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    if (!narrow) setDrawer(false);
  }, [narrow]);
  return {
    phone, compact, toggleCompact, narrow,
    open: narrow ? drawer : pinned,
    toggle: narrow ? () => setDrawer(!drawer) : togglePin,
    closeDrawer: () => setDrawer(false),
  };
}
