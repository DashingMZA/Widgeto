import type { EffectId, Sound } from "./effects";

/**
 * The music player plays in exactly one place — the manager window, the only
 * one that lives for the whole run, like the radio — and every other window
 * is a remote for it. Remotes send commands; the manager answers each change
 * with the whole state, so a window that opens late only has to say hello.
 *
 * The songs and playlists themselves live on the native side (`music_*`
 * commands); everyone reads those directly, and the player state names songs
 * by id.
 */
export const PLAYER_EVT = {
  /** anyone -> manager: do this (Windows' media keys come in here too) */
  cmd: "player:cmd",
  /** manager -> everyone: this is how things are now */
  state: "player:state",
  /** remote -> manager: I just opened, tell me the state */
  hello: "player:hello",
  /** native -> manager: songs opened from Explorer, to play */
  open: "player:open",
} as const;

export const MUSIC_EVT = {
  /** native -> everyone: the songs or playlists changed */
  changed: "music:changed",
  /** native -> everyone: a folder scan's progress */
  scan: "music:scan",
} as const;

/** Where the native side serves songs and covers (`music://` on Windows). */
export const MUSIC_ORIGIN = "http://music.localhost";
export const trackUrl = (id: number) => `${MUSIC_ORIGIN}/track/${id}`;
export const artUrl = (key: string | null | undefined) => (key ? `${MUSIC_ORIGIN}/art/${key}` : null);

/** A song as the pages know it. */
export interface TrackInfo {
  id: number;
  title: string;
  artist: string | null;
  album: string | null;
  /** seconds; 0 when the file did not say */
  secs: number;
  /** the cover's key, for `artUrl` */
  art: string | null;
}

export interface Playlist {
  /** 0 for one not saved yet */
  id: number;
  name: string;
  tracks: number[];
  /** Unix ms */
  created: number;
  /** this list's own crossfade in seconds, or null to follow the player */
  crossfade: number | null;
  /** this list's own sound, or null to follow the player */
  effect: EffectId | null;
  /** the playlists it was mixed from */
  mixOf: number[];
}

export interface ScanProgress {
  busy: boolean;
  done: number;
  total: number;
}

export type Repeat = "off" | "all" | "one";

export interface PlayerState {
  /** the song loaded, playing or paused */
  current: TrackInfo | null;
  playing: boolean;
  /** where it was at `at` (Unix ms), moving at `rate` song-seconds a second while playing */
  positionSec: number;
  at: number;
  rate: number;
  /** the song's length as the player measured it, else the tags' */
  durationSec: number;
  /** what plays, in order, and which of it is on */
  queue: number[];
  index: number;
  /** the playlist the queue came from, if any */
  playlistId: number | null;
  shuffle: boolean;
  repeat: Repeat;
  /** the player's own volume, 0 – 1 (not the system's) */
  volume: number;
  /** seconds songs blend into each other; 0 is a clean cut */
  crossfade: number;
  effect: EffectId;
  custom: Sound;
  /** a playlist's own crossfade or sound, while one is playing */
  listCrossfade: number | null;
  listEffect: EffectId | null;
  error: string | null;
}

export type PlayerCmd =
  /** a new queue; `start` is the index to begin at */
  | { type: "play"; ids: number[]; start?: number; playlistId?: number | null }
  | { type: "playPlaylist"; id: number; shuffle?: boolean }
  | { type: "toggle" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "next" }
  | { type: "prev" }
  | { type: "seek"; sec: number }
  | { type: "jump"; index: number }
  /** add to the end, or right after the current song */
  | { type: "enqueue"; ids: number[]; next?: boolean }
  | { type: "unqueue"; index: number }
  | { type: "move"; index: number; by: -1 | 1 }
  | { type: "clear" }
  | { type: "shuffle" }
  | { type: "repeat" }
  | { type: "volume"; volume: number }
  | { type: "crossfade"; seconds: number }
  | { type: "effect"; effect: EffectId; custom?: Partial<Sound> }
  /** look through the music folders again */
  | { type: "rescan" };

export const EMPTY_PLAYER: PlayerState = {
  current: null,
  playing: false,
  positionSec: 0,
  at: 0,
  rate: 0,
  durationSec: 0,
  queue: [],
  index: -1,
  playlistId: null,
  shuffle: false,
  repeat: "off",
  volume: 0.8,
  crossfade: 3,
  effect: "off",
  custom: { rate: 1, reverb: 0, bass: 0, muffle: 0, pan: 0 },
  listCrossfade: null,
  listEffect: null,
  error: null,
};

/** Where the song is now, from the last stamp. A `now` older than the stamp never runs it backwards. */
export const positionAt = (s: PlayerState, now: number) =>
  Math.min(s.durationSec || Infinity, s.positionSec + (s.playing ? (Math.max(0, now - s.at) / 1000) * s.rate : 0));

/** "Artist · Album", or whichever of them there is. */
export const byLine = (t: TrackInfo) => [t.artist, t.album].filter(Boolean).join(" · ");

/** How songs are grouped for a smart shuffle: by artist, else by album, else on their own. */
export const shuffleGroup = (t: TrackInfo | undefined) =>
  (t?.artist ?? t?.album ?? `#${t?.id ?? 0}`).toLowerCase();

export const MAX_CROSSFADE = 12;
