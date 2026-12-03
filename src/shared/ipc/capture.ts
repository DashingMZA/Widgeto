import { call } from "./commands";

/** Screenshots, recordings, colours and the microphone. */

export type CaptureKind = "shot" | "video" | "voice";

/** Something captured. The page only ever holds its id, never where it is. */
export interface Capture {
  id: number;
  kind: CaptureKind;
  name: string;
  /** unix milliseconds */
  at: number;
  bytes: number;
  w: number;
  h: number;
  /** how long it is, for a recording */
  secs: number;
}

export const listCaptures = () => call<Capture[]>("library_list");
export const openCapture = (id: number) => call<void>("library_open", { id });
export const revealCapture = (id: number) => call<void>("library_reveal", { id });
export const copyCapture = (id: number) => call<void>("library_copy", { id });
export const renameCapture = (id: number, name: string) => call<Capture>("library_rename", { id, name });
export const trashCapture = (id: number) => call<void>("library_trash", { id });
/** Where a kind of capture is saved; an empty choice is the default folder. */
export const captureFolder = (kind: CaptureKind, chosen: string) =>
  call<string>("library_folder", { kind, chosen: chosen || null });
export const openCaptureFolder = (kind: CaptureKind, chosen: string) =>
  call<void>("library_open_folder", { kind, chosen: chosen || null });

/** native -> every window: the list of captures changed */
export const LIBRARY_EVT = "library:changed";

/* ------------------------------------------------------------ screenshot */

export interface ShotTaken extends Capture {
  /** data URL */
  thumb: string;
  copied: boolean;
}

/** null when the user backs out. */
export const takeShot = (req: {
  what: "area" | "screen";
  delay: number;
  hideIsland: boolean;
  folder: string | null;
  hint: string;
  rtl: boolean;
}) => call<ShotTaken | null>("shot_take", { req });

export const shotThumb = (id: number) => call<string>("shot_thumb", { id });
export const shotText = (id: number) => call<{ preview: string; count: number }>("shot_text", { id });

/* ---------------------------------------------------------------- colour */

/** The colours picked, first to last; null when the user backs out. */
export const pickColours = (hint: string, rtl: boolean, hideIsland: boolean) =>
  call<string[] | null>("colour_pick", { hint, rtl, hideIsland });

export const copyText = (text: string) => call<void>("copy_text", { text });

/* ------------------------------------------------------------- recording */

export type RecQuality = "low" | "medium" | "high";
export type VoiceFormat = "m4a" | "wav";

export interface RecStatus {
  what: "screen" | "voice" | null;
  state: "idle" | "countdown" | "recording" | "paused" | "saving";
  /** seconds until it starts */
  left: number;
  elapsedMs: number;
  mic: boolean;
  system: boolean;
}

export const REC_EVT = {
  /** native -> every window: a RecStatus, whenever it changes */
  state: "rec:state",
  /** native -> every window: a Capture, with `cut` when it ended early */
  saved: "rec:saved",
  /** native -> every window: why there is no file */
  failed: "rec:failed",
} as const;

export type RecSaved = Capture & { cut: "gone" | "failed" | null };

export interface RecRequest {
  what: "screen" | "voice";
  place: "area" | "screen";
  fps: number;
  quality: RecQuality;
  cursor: boolean;
  mic: boolean;
  micId: string | null;
  system: boolean;
  format: VoiceFormat;
  countdown: number;
  hideIsland: boolean;
  folder: string | null;
  hint: string;
  rtl: boolean;
}

/** False when the user backs out of choosing what to record. */
export const startRec = (req: RecRequest) => call<boolean>("rec_start", { req });
export const stopRec = () => call<void>("rec_stop");
export const pauseRec = (on?: boolean) => call<void>("rec_pause", { on: on ?? null });
export const recStatus = () => call<RecStatus>("rec_status");
/** How loud each source has been since the last look, 0 – 1. */
export const recLevels = () => call<{ mic: number; system: number }>("rec_levels");
/** Ends a running recording and waits for its file. */
export const finishRec = () => call<void>("rec_finish");

export interface MicName {
  id: string;
  name: string;
  default: boolean;
}

export const listMics = () => call<MicName[]>("rec_mics");

/* ------------------------------------------------------------ microphone */

export interface Mic {
  present: boolean;
  muted: boolean;
}

export const micState = () => call<Mic>("mic_state");
/** Mutes every microphone, or turns them back on; leave it out to flip. */
export const muteMic = (on?: boolean) => call<Mic>("mic_mute", { on: on ?? null });
