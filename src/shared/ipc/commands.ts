import { isTauri } from "@/shared/lib/env";
import type { RadioQuery, Station } from "@/shared/radio/protocol";

/**
 * The data layer is Rust: every call below is a Tauri command, so there is no
 * HTTP server, no port and no CORS. Outside Tauri (plain `npm run dev`) the
 * commands do not exist, and the hooks fall back to sample data.
 */
export type Source = "live" | "cache" | "stale";

/** Every command returns its payload flattened alongside cache provenance. */
type Fetched<T> = T & { source: Source; age: number };

export interface Weather {
  place: string;
  country: string | null;
  tempC: number;
  feelsC: number;
  humidity: number;
  windKph: number;
  condition: string;
  icon: "sun" | "part" | "cloud" | "rain" | "snow" | "storm";
  forecast: { day: string; icon: Weather["icon"]; hiC: number; loC: number }[];
}

export interface Asset {
  symbol: string;
  kind: "crypto" | "metal" | "fiat";
  name: string;
  /** in the quote currency */
  price: number;
  /** percent; null when the source has nothing honest to say */
  change24h: number | null;
  change7d: number | null;
  /** hourly over the last day / every 3 h over the week; empty without history */
  spark24h: number[];
  spark7d: number[];
}

export interface Markets {
  assets: Asset[];
  quote: string;
  /** rial and toman only: the open-market rate, or the official fallback */
  rateSource: "market" | "official" | null;
}

/** A place the city search offers. */
export interface Place {
  id: number;
  name: string;
  region: string | null;
  country: string | null;
  countryCode: string | null;
  lat: number;
  lon: number;
}

export async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) throw new Error("offline: data commands need the desktop app");
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

/** With coordinates the name is only a label; without, it is geocoded. */
export const fetchWeather = (place: string, lat?: number | null, lon?: number | null) =>
  call<Fetched<Weather>>("weather", { place, lat: lat ?? null, lon: lon ?? null });

/** Places matching what has been typed so far, named in `lang` where known. */
export const searchPlaces = (query: string, lang: "en" | "fa") =>
  call<Place[]>("places", { query, lang });

export const fetchMarkets = (symbols: string[], quote: string) =>
  call<Fetched<Markets>>("markets", { symbols, quote });

/** Coarse location from the IP address, for "use my location". */
export const fetchWhereami = () =>
  call<Fetched<{ city: string | null; country: string | null; lat: number | null; lon: number | null }>>("whereami");

export const fetchQuote = () => call<{ text: string; who: string }>("quote");

export const fetchHealth = () => call<{ ok: boolean; cached: number }>("data_health");

/* ------------------------------------------------------------ local system */

export interface SystemStats {
  cpu: number;
  cpuCores: number[];
  memUsed: number;
  memTotal: number;
  memPct: number;
  diskUsed: number;
  diskTotal: number;
  diskPct: number;
  uptimeSec: number;
  hostName: string | null;
}

export interface NetStats {
  downBps: number;
  upBps: number;
  totalRx: number;
  totalTx: number;
}

export interface BatteryStats {
  present: boolean;
  percent: number;
  charging: boolean;
  full: boolean;
  secsLeft: number | null;
  health: number | null;
  tempC: number | null;
}

export interface MediaNow {
  playing: boolean;
  title: string | null;
  artist: string | null;
  album: string | null;
  app: string | null;
  positionSec: number | null;
  durationSec: number | null;
  /** null when the player does not report it */
  shuffle?: boolean | null;
  repeat?: "none" | "track" | "list" | null;
  /** what the player allows; null means it did not say */
  canSeek?: boolean | null;
  canShuffle?: boolean | null;
  canRepeat?: boolean | null;
  canNext?: boolean | null;
  canPrev?: boolean | null;
}

export const fetchSystem = () => call<SystemStats>("system_stats");
export const fetchNet = () => call<NetStats>("net_stats");
export const fetchBattery = () => call<BatteryStats>("battery_stats");
export const fetchMedia = () => call<MediaNow>("media_now");
/** The current track's cover as a data URL; null when the player has none. */
export const fetchMediaArt = () => call<string | null>("media_art");

export interface LyricLine {
  /** seconds into the track; null when the lyrics are not timed */
  t: number | null;
  /** empty for an instrumental break */
  text: string;
}

export interface Lyrics {
  synced: boolean;
  instrumental: boolean;
  /** empty when there are none */
  lines: LyricLine[];
}

/** Lyrics from LRCLIB, matched by name and length. */
export const fetchLyrics = (title: string, artist: string, durationSec: number): Promise<Lyrics> =>
  call<Fetched<Lyrics>>("lyrics", { title, artist, durationSec });

export type MediaAction = "play" | "pause" | "toggle" | "next" | "prev" | "shuffle" | "repeat";

export const mediaControl = (action: MediaAction) => call<void>("media_control", { action });

/** Jump the playhead to `seconds` into the current track. */
export const mediaSeek = (seconds: number) => call<void>("media_seek", { seconds });

/* ---------------------------------------------------------------- volume */

export interface Volume {
  /** 0 – 1 */
  level: number;
  muted: boolean;
}

export const fetchVolume = () => call<Volume>("volume_get");
export const setVolume = (level: number) => call<Volume>("volume_set", { level });
export const setMuted = (muted: boolean) => call<Volume>("volume_mute", { muted });

/** Opens a URL, a file, a folder, an installed app or an executable. */
export const launch = (target: string) => call<void>("launch", { target });

/** Something Quick Launch or the startup list can open. */
export interface LaunchItem {
  name: string;
  url: string;
}

/**
 * A target's icon as a data URL — the site's favicon, or the icon Windows shows
 * for the app, file or folder. The webviews never load remote images, so this
 * is the only way an icon reaches them.
 */
export const launchIcon = (target: string) => call<string | null>("launch_icon", { target });

/** Every app in the Start menu's "All apps" list, Store apps included. */
export const installedApps = () => call<LaunchItem[]>("installed_apps");

/** Mirrors the startup list to disk, where the login launch reads it. */
export const setStartupApps = (apps: LaunchItem[], gapSec: number) =>
  call<void>("set_startup_apps", { apps, gapSec });

/** Opens the startup list now, in order, to try it out. */
export const runStartupAppsNow = () => call<void>("run_startup_apps_now");

/* -------------------------------------------------------------- calendar */

export interface CalEvent {
  summary: string;
  location: string | null;
  /** YYYY-MM-DD */
  date: string;
  startMin: number | null;
  endMin: number | null;
  allDay: boolean;
  calendar: string;
}

export const fetchEvents = (paths: string[], days: number) =>
  call<CalEvent[]>("calendar_events", { paths, days });

/* ----------------------------------------------------------------- radio */


/** Stations in the Radio Browser directory, the most listened to first. */
export const radioSearch = (query: RadioQuery) =>
  call<Fetched<{ stations: Station[] }>>("radio_search", { query });

/** A station's icon as a data URL; null when it has none worth showing. */
export const radioFavicon = (url: string) => call<string | null>("radio_favicon", { url });

/** Counts a play with the directory, which is how it ranks stations. */
export const radioClick = (id: string) => call<void>("radio_click", { id });

/** The song a stream says it is playing, from its in-band metadata. */
export const radioNowTitle = (url: string) => call<string | null>("radio_now_title", { url });

/** Relabel the tray menu in the UI's language. */
export async function setTrayLanguage(lang: "en" | "fa"): Promise<void> {
  if (!isTauri()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("set_tray_language", { lang });
}
