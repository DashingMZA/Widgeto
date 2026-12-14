import type { WidgetKind } from "@/shared/types/widget";
import type { CountdownConfig } from "@/shared/countdown/next";

export interface QuickLink {
  name: string;
  url: string;
}

/**
 * Per-widget settings. Every kind has an entry (often empty) so the shape is
 * exhaustive and a widget's own panel can be derived from it.
 */
export const DEFAULT_CONFIG = {
  clock: { label: "AMS", showSeconds: true },
  /**
   * `place` is the label shown; `lat`/`lon` are set when it was picked from
   * the city search, and null for a name typed before the search existed —
   * that one is still geocoded by name.
   */
  weather: {
    place: "Amsterdam",
    // null by default: a stored `place` from before the search would
    // otherwise inherit Amsterdam's coordinates
    country: null as string | null,
    lat: null as number | null,
    lon: null as number | null,
    refreshSec: 600,
    /** "words" says it in a sentence on the tile's ground; "sky" paints the sky there */
    style: "words" as "words" | "sky",
  },
  system: { refreshSec: 2 },
  calendar: { sources: [] as string[], days: 14 },
  tasks: {},
  /** "media" follows whatever plays on the system; "radio" is Widgeto's own player */
  music: { refreshSec: 2, source: "media" as "media" | "radio", lyrics: true },
  notes: { fontSize: 12 },
  pomodoro: { focusMin: 25, shortMin: 5, longMin: 15 },
  markets: {
    symbols: ["BTC", "ETH", "SOL"] as string[],
    /** the currency every price is shown in; IRT is the toman */
    quote: "USD",
    /** "featured" leads with the first symbol; "list" gives every row equal weight */
    layout: "featured" as "featured" | "list",
    period: "24h" as "24h" | "7d",
    chart: true,
    /** 18.1B rather than 18,140,000,000 */
    compact: true,
    /** step the lead through the watchlist, every `rotateSec` */
    rotate: false,
    rotateSec: 8,
    refreshSec: 60,
  },
  launcher: {
    links: [
      { name: "Gmail", url: "https://mail.google.com" },
      { name: "Calendar", url: "https://calendar.google.com" },
      { name: "Drive", url: "https://drive.google.com" },
      { name: "YouTube", url: "https://youtube.com" },
      { name: "Spotify", url: "https://open.spotify.com" },
      { name: "Notion", url: "https://notion.so" },
    ] as QuickLink[],
  },
  network: { refreshSec: 2 },
  battery: { refreshSec: 20 },
  /** `hue` is null for the animal's own colours, or 0–359 for a colour of your own */
  pet: { name: "Mochi", hue: null as number | null, species: "cat" as "cat" | "bun" | "blob" | "fox" },
  countdown: { nowruz: true, dates: [], island: true } as CountdownConfig,
} satisfies Record<WidgetKind, object>;

export type ConfigOf<K extends WidgetKind> = (typeof DEFAULT_CONFIG)[K];

/** Merge a stored partial over the defaults for that kind. */
export function configOf<K extends WidgetKind>(
  kind: K,
  stored: Record<string, unknown> | undefined,
): ConfigOf<K> {
  return { ...DEFAULT_CONFIG[kind], ...(stored ?? {}) } as ConfigOf<K>;
}

/** A tile that paints its own ground, so dark or light has nothing to change. */
export const paintsGround = (kind: WidgetKind, stored: Record<string, unknown> | undefined) =>
  kind === "weather" && configOf("weather", stored).style === "sky";

/** Which kinds expose a settings panel at all. */
export const HAS_CONFIG = new Set<WidgetKind>([
  "clock", "weather", "notes", "pomodoro", "markets", "launcher", "pet", "music", "countdown",
]);

/** Kinds that poll for data and therefore expose a refresh interval. */
export const POLLING: Partial<Record<WidgetKind, { min: number; max: number }>> = {
  system: { min: 1, max: 60 },
  network: { min: 1, max: 60 },
  battery: { min: 5, max: 300 },
  music: { min: 1, max: 30 },
  weather: { min: 60, max: 3600 },
  markets: { min: 15, max: 900 },
};
