import { useLayoutEffect, useRef } from "react";

export function LiveValue({ children }: { children: string | number }) {
  const element = useRef<HTMLSpanElement>(null);
  const previous = useRef(children);
  useLayoutEffect(() => {
    if (previous.current === children) return;
    previous.current = children;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const glow = "color-mix(in srgb, var(--text) 17%, transparent)";
    const fade = element.current?.animate([
      { backgroundColor: glow, boxShadow: `0 0 0 4px ${glow}`, offset: 0.18 },
      { backgroundColor: "transparent", boxShadow: "0 0 0 4px transparent" },
    ], { duration: 1100, easing: "ease-out" });
    return () => fade?.cancel();
  }, [children]);
  return <span ref={element} className="live-value">{children}</span>;
}
