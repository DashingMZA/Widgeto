/**
 * The Dynamic Island is its own window kind: one always-on-top strip at the
 * top centre of the primary display. The manager owns its lifetime and pushes
 * it a small config; everything else — media, battery, the focus timer — the
 * island reads for itself.
 */
import type { AiTarget } from "@/shared/ai/client";
import type { Lang } from "@/shared/i18n/locale";
import type { CaptureOptions, IslandAlign, IslandEffect, IslandGlow, IslandIdle, IslandLookWhen, IslandStyle, IslandTab } from "@/shared/types/settings";

export const ISLAND_LABEL = "island";

/**
 * The OS window is fixed at the largest the island can get — a stretched-out
 * Ask chat at the biggest scale — and the island morphs inside it. Everything
 * outside the island's shape is click-through, so the spare room costs nothing
 * but a little transparent surface.
 */
export const ISLAND_WINDOW = { width: 820, height: 600 } as const;

/** Room kept between the island and the window's side when it hugs one: enough for the notch's widest corner. */
export const ISLAND_SIDE_PAD = 36;

export const ISLAND_EVT = {
  /** manager -> island: here is your config */
  config: "island:config",
  /** island -> manager: I am up, send me my config */
  hello: "island:hello",
  /** native -> island: the pointer entered or left the island's shape */
  hover: "island:hover",
  /** native -> island: a full-screen app or presentation took over */
  fullscreen: "island:fullscreen",
  /** native -> island: the system volume or mute changed */
  volume: "island:volume",
  /** native -> island: which apps are using the mic and camera */
  privacy: "island:privacy",
  /** native -> island: Caps Lock toggled */
  caps: "island:caps",
  /** native -> island: something new was copied */
  clip: "island:clip",
  /** manager -> island: the Ask hotkey was pressed */
  ask: "island:ask",
  /** manager or tray -> island: tuck into the top edge (true), come back (false) or toggle (null) */
  tuck: "island:tuck",
  /** manager -> island: the copy-text-from-screen hotkey was pressed */
  ocr: "island:ocr",
  /** native -> island: the microphones were muted or turned back on */
  mic: "island:mic",
  /** manager -> island: a capture hotkey was pressed (payload: a CaptureAct) */
  act: "island:act",
  /** island -> manager: a capture option was changed in the panel (payload: the changed ones) */
  options: "island:options",
  /** manager -> island: a newer version is ready to install (payload: the version) */
  update: "island:update",
} as const;

/** What a capture hotkey asks for. */
export type CaptureAct = "shot" | "record" | "voice" | "colour";

/** What was just copied, as the native watcher describes it. */
export interface Clip {
  /** "hidden": marked private by the app that copied it (a password manager), or nothing showable */
  kind: "text" | "link" | "image" | "files" | "hidden";
  /** a one-line preview of the text, or the first file's name */
  text: string | null;
  /** characters of text, or how many files */
  count: number;
  /** an image's size in pixels, 0 when unknown */
  width: number;
  height: number;
}

/** Text read off the screen or out of an image; all of it is on the clipboard. */
export interface FoundText {
  /** one line of it */
  preview: string;
  /** characters in all of it */
  count: number;
}

/** Apps using the microphone and the camera right now. */
export interface Privacy {
  mic: string[];
  camera: string[];
}

export interface IslandConfig {
  /** the UI language, already resolved by the manager */
  language: Lang;
  accent: string;
  clock24h: boolean;
  temperatureUnit: "C" | "F";
  reduceMotion: boolean;
  /** brief pop-outs for track changes, charging, timers and captured notes */
  activities: boolean;
  /** a pop-out when something is copied; needs `activities` too */
  clipboard: boolean;
  /** slide away while a full-screen app or game is in front */
  hideInFullscreen: boolean;
  /** a floating pill, or a notch hanging from the top edge */
  style: IslandStyle;
  /** which side of its window the island hugs; the window itself is placed by the manager */
  align: IslandAlign;
  /** gap above the pill, in island units */
  top: number;
  scale: number;
  roundness: number;
  opacity: number;
  /** frosted glass behind it while `opacity` is below 1 */
  blur: boolean;
  earSize: number;
  openOn: "hover" | "click";
  openDelay: number;
  wheelVolume: boolean;
  /** lyrics in the music pill and the Now playing tab */
  lyrics: boolean;
  defaultTab: "auto" | IslandTab;
  /** tabs the user switched off; Ask is governed by `ai` */
  hiddenTabs: IslandTab[];
  idle: IslandIdle;
  /** a glow along the bottom edge while it rests */
  glow: IslandGlow;
  /** a scene along the bottom while it rests */
  effect: IslandEffect;
  /** when the glow and the scene show */
  lookWhen: IslandLookWhen;
  /** the Weather widget's place, reused so the island needs no setting of its own */
  weatherPlace: string | null;
  /** its coordinates, when the place was picked from the city search */
  weatherAt: { lat: number; lon: number } | null;
  focus: { focusMin: number; shortMin: number; longMin: number };
  capture: CaptureOptions;
  /** the capture shortcuts, to show beside their buttons */
  captureKeys: Record<CaptureAct | "mic", string>;
  /** null while Ask AI is switched off */
  ai: (AiTarget & { hotkey: string }) | null;
}
