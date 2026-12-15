import { useEffect, useState, useSyncExternalStore, type ComponentType } from "react";
import * as art from "./SeasonalArtwork";

type SeasonalDateRule = {
  month: number;
  startDay: number;
  endDay?: number;
};

type SeasonalDateRange = {
  start: Date;
  end?: Date;
};

type SeasonalEffectDefinition = {
  id: string;
  labelKey: string;
  dates?: readonly SeasonalDateRule[];
  getDateRanges?: (year: number) => readonly SeasonalDateRange[];
  Artwork: ComponentType;
};

function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(year, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
}

function swedishMidsummer(year: number): SeasonalDateRange {
  const eve = new Date(year, 5, 19);
  eve.setDate(eve.getDate() + ((5 - eve.getDay() + 7) % 7));
  const day = new Date(eve);
  day.setDate(day.getDate() + 1);
  return { start: eve, end: day };
}

export const SEASONAL_EFFECTS = [
  {
    id: "valentines-day",
    labelKey: "debug.seasonalEffects.valentinesDay",
    dates: [{ month: 2, startDay: 14 }],
    Artwork: art.Valentine,
  },
  {
    id: "april-fools-day",
    labelKey: "debug.seasonalEffects.aprilFoolsDay",
    dates: [{ month: 4, startDay: 1 }],
    Artwork: art.AprilFools,
  },
  {
    id: "easter",
    labelKey: "debug.seasonalEffects.easter",
    getDateRanges: (year) => {
      const sunday = easterSunday(year);
      const friday = new Date(sunday);
      friday.setDate(friday.getDate() - 2);
      const monday = new Date(sunday);
      monday.setDate(monday.getDate() + 1);
      return [{ start: friday, end: monday }];
    },
    Artwork: art.Easter,
  },
  {
    id: "halloween",
    labelKey: "debug.seasonalEffects.halloween",
    dates: [{ month: 10, startDay: 31 }],
    Artwork: art.Halloween,
  },
  {
    id: "christmas",
    labelKey: "debug.seasonalEffects.christmas",
    dates: [{ month: 12, startDay: 14, endDay: 28 }],
    Artwork: art.Christmas,
  },
  {
    id: "new-year",
    labelKey: "debug.seasonalEffects.newYear",
    dates: [
      { month: 12, startDay: 31 },
      { month: 1, startDay: 1 },
    ],
    Artwork: art.NewYear,
  },
  {
    id: "sweden-national-day",
    labelKey: "debug.seasonalEffects.swedenNationalDay",
    dates: [{ month: 6, startDay: 6 }],
    Artwork: art.Sweden,
  },
  {
    id: "swedish-midsummer",
    labelKey: "debug.seasonalEffects.swedishMidsummer",
    getDateRanges: (year) => [swedishMidsummer(year)],
    Artwork: art.Midsummer,
  },
  {
    id: "st-lucia-day",
    labelKey: "debug.seasonalEffects.stLuciaDay",
    dates: [{ month: 12, startDay: 13 }],
    Artwork: art.Lucia,
  },
  {
    id: "ukraine-independence-day",
    labelKey: "debug.seasonalEffects.ukraineIndependenceDay",
    dates: [{ month: 8, startDay: 24 }],
    Artwork: art.Ukraine,
  },
] as const satisfies readonly SeasonalEffectDefinition[];

export type SeasonalEffect = (typeof SEASONAL_EFFECTS)[number];
export type SeasonalEffectId = SeasonalEffect["id"];

export type SeasonalEffectOverride = {
  enabled: boolean;
  effectId: SeasonalEffectId;
};

const OVERRIDE_ENABLED_KEY = "tally-seasonal-effect-override";
const OVERRIDE_EFFECT_KEY = "tally-seasonal-effect-id";
const DEFAULT_EFFECT_ID = SEASONAL_EFFECTS[0].id;

function defaultOverride(): SeasonalEffectOverride {
  return { enabled: false, effectId: DEFAULT_EFFECT_ID };
}

function loadSeasonalEffectOverride(): SeasonalEffectOverride {
  try {
    const storedEffectId = sessionStorage.getItem(OVERRIDE_EFFECT_KEY);
    return {
      enabled: sessionStorage.getItem(OVERRIDE_ENABLED_KEY) === "true",
      effectId: isSeasonalEffectId(storedEffectId)
        ? storedEffectId
        : DEFAULT_EFFECT_ID,
    };
  } catch {
    return defaultOverride();
  }
}

let volatileOverride = loadSeasonalEffectOverride();
const overrideSubscribers = new Set<() => void>();

function isSeasonalEffectId(value: string | null): value is SeasonalEffectId {
  return SEASONAL_EFFECTS.some((effect) => effect.id === value);
}

function dateRanges(effect: SeasonalEffectDefinition, year: number) {
  if (effect.getDateRanges) return effect.getDateRanges(year);
  return (effect.dates ?? []).map((rule) => ({
    start: new Date(year, rule.month - 1, rule.startDay),
    end: new Date(year, rule.month - 1, rule.endDay ?? rule.startDay),
  }));
}

function matchesDate(effect: SeasonalEffectDefinition, date: Date) {
  const current = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return dateRanges(effect, date.getFullYear()).some(({ start, end = start }) =>
    current >= start && current <= end,
  );
}

export function formatSeasonalEffectDates(
  effect: SeasonalEffectDefinition,
  locale: string,
  year = new Date().getFullYear(),
): string {
  const format = new Intl.DateTimeFormat(locale, {
    month: "long",
    day: "numeric",
  });
  const ranges = dateRanges(effect, year).map(({ start, end }) => {
    if (!end || start.getTime() === end.getTime()) return format.format(start);
    return format.formatRange(start, end);
  });

  return new Intl.ListFormat(locale, {
    style: "long",
    type: "conjunction",
  }).format(ranges);
}

export function resolveSeasonalEffect(
  date: Date,
  override?: SeasonalEffectOverride | null,
): SeasonalEffect | null {
  if (override?.enabled) {
    return (
      SEASONAL_EFFECTS.find((effect) => effect.id === override.effectId) ?? null
    );
  }
  return SEASONAL_EFFECTS.find((effect) => matchesDate(effect, date)) ?? null;
}

export function readSeasonalEffectOverride(): SeasonalEffectOverride {
  return volatileOverride;
}

export function writeSeasonalEffectOverride(
  override: SeasonalEffectOverride,
): void {
  volatileOverride = override;
  try {
    sessionStorage.setItem(OVERRIDE_ENABLED_KEY, String(override.enabled));
    sessionStorage.setItem(OVERRIDE_EFFECT_KEY, override.effectId);
  } catch {
    // The in-memory value still keeps the preview usable for this document.
  }
  overrideSubscribers.forEach((notify) => notify());
}

function subscribeToSeasonalEffectOverride(notify: () => void) {
  overrideSubscribers.add(notify);
  return () => overrideSubscribers.delete(notify);
}

export function useSeasonalEffectOverride() {
  const override = useSyncExternalStore(
    subscribeToSeasonalEffectOverride,
    readSeasonalEffectOverride,
    readSeasonalEffectOverride,
  );

  return [override, writeSeasonalEffectOverride] as const;
}

function useLocalDateNow() {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const current = new Date();
    const nextDay = new Date(current);
    nextDay.setHours(24, 0, 0, 0);
    const delay = Math.max(1, nextDay.getTime() - current.getTime() + 50);
    const timer = window.setTimeout(() => setNow(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [now]);

  return now;
}

export function useActiveSeasonalEffect(): SeasonalEffect | null {
  const [override] = useSeasonalEffectOverride();
  const now = useLocalDateNow();
  return resolveSeasonalEffect(new Date(now), override);
}
