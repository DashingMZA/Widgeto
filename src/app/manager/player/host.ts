import { useEffect } from "react";
import { t } from "@/app/manager/i18n";
import { allowFirstPlay } from "../lib/firstPlay";
import { useApp } from "../store";
import { isTauri } from "@/shared/lib/env";
import {
  musicPlaylists, musicScan, musicSmtcClear, musicSmtcUpdate, musicTakePending, musicTracks,
} from "@/shared/ipc/player";
import { muffleHz, soundOf, tidySound, type EffectId } from "@/shared/player/effects";
import {
  MAX_CROSSFADE, MUSIC_EVT, PLAYER_EVT, shuffleGroup, trackUrl,
  type PlayerCmd, type PlayerState, type Playlist, type Repeat, type TrackInfo,
} from "@/shared/player/protocol";
import { smartShuffle } from "@/shared/player/shuffle";
import { handleRadio, radioOn } from "../radio/host";

/**
 * The one music player. Like the radio it lives in the manager window, the
 * only one that exists for the whole run, so music started from the island
 * keeps going when the island closes.
 *
 * Two decks — two audio elements — take turns, so one song can fade out
 * while the next fades in. Both feed one Web Audio chain that shapes the
 * sound (bass, muffle, reverb, circling pan); speed is the elements' own
 * playback rate with the pitch left to follow it, as in a "slowed" remix.
 * Every fade and wobble runs on the audio thread, so they keep time while
 * this window sits hidden in the tray.
 *
 * The queue, where it was and how it sounds are kept in the store; what is
 * loaded and playing right now is kept here.
 */

/** A skip or a click on another song: a quick blend instead of a hard cut. */
const SKIP_FADE = 0.3;
/** Songs shorter than this many crossfades just cut. */
const SHORT_SONG = 3;
/** How often the place in a playing song is written down, for after a restart. */
const SAVE_EVERY_MS = 15_000;
/** Explorer opens a multi-file selection as one launch per file: opens this close together are one batch. */
const BATCH_MS = 1500;
/** Back past this many seconds in, "previous" restarts the song instead. */
const RESTART_AFTER = 3;

interface Deck {
  el: HTMLAudioElement;
  gain: GainNode | null;
  /** the song loaded, if any */
  id: number | null;
  /** bumped on every load, so a late timer never stops the song after */
  gen: number;
}

interface Chain {
  ctx: AudioContext;
  input: GainNode;
  bass: BiquadFilterNode;
  muffle: BiquadFilterNode;
  dry: GainNode;
  wet: GainNode;
  depth: GainNode;
  master: GainNode;
}

let chain: Chain | null = null;
const decks: Deck[] = [];
let active = 0;

const live = {
  playing: false,
  error: null as string | null,
  /** songs in a row that would not play, so a dead queue stops instead of spinning */
  misses: 0,
  /** a playlist's own crossfade and sound, until the user picks their own */
  listFade: null as number | null,
  listEffect: null as EffectId | null,
};

/** What the native side knows, by id. */
let tracks = new Map<number, TrackInfo>();
let playlists = new Map<number, Playlist>();

const prefs = () => useApp.getState().player;
const setPrefs = (patch: Parameters<ReturnType<typeof useApp.getState>["setPlayer"]>[0]) =>
  useApp.getState().setPlayer(patch);
const info = (id: number | null | undefined) => (id == null ? null : (tracks.get(id) ?? null));

/* ------------------------------------------------------------------ sound */

/** A room to put the music in: two seconds and a bit of noise that dies away. */
function impulse(ctx: AudioContext, seconds = 2.6, decay = 2.4) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

/** Built on the first play; an AudioContext made before then would hold the device for nothing. */
function ensureChain(): Chain {
  if (chain) return chain;
  const ctx = new AudioContext({ latencyHint: "playback" });
  const input = ctx.createGain();
  const bass = ctx.createBiquadFilter();
  bass.type = "lowshelf";
  bass.frequency.value = 110;
  const muffle = ctx.createBiquadFilter();
  muffle.type = "lowpass";
  muffle.Q.value = 0.6;
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx);
  const pan = ctx.createStereoPanner();
  // 8D: a slow sine swings the sound from ear to ear
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.12;
  const depth = ctx.createGain();
  depth.gain.value = 0;
  lfo.connect(depth).connect(pan.pan);
  lfo.start();
  const master = ctx.createGain();

  input.connect(bass).connect(muffle);
  muffle.connect(dry).connect(pan);
  muffle.connect(verb).connect(wet).connect(pan);
  pan.connect(master).connect(ctx.destination);

  chain = { ctx, input, bass, muffle, dry, wet, depth, master };
  for (const d of decks) plug(d);
  applySound(true);
  applyVolume();
  return chain;
}

function plug(d: Deck) {
  if (!chain || d.gain) return;
  const src = chain.ctx.createMediaElementSource(d.el);
  d.gain = chain.ctx.createGain();
  d.gain.gain.value = 0;
  src.connect(d.gain).connect(chain.input);
}

const effectNow = (): EffectId => live.listEffect ?? prefs().effect;
const fadeNow = () => (prefs().repeat === "one" ? 0 : (live.listFade ?? prefs().crossfade));

function applySound(instant = false) {
  const s = soundOf(effectNow(), prefs().custom);
  for (const d of decks) {
    d.el.preservesPitch = false;
    d.el.defaultPlaybackRate = s.rate;
    d.el.playbackRate = s.rate;
  }
  if (!chain) return;
  const now = chain.ctx.currentTime;
  const glide = instant ? 0.001 : 0.25;
  const to = (p: AudioParam, v: number) => {
    p.cancelScheduledValues(now);
    p.setTargetAtTime(v, now, glide / 3);
  };
  to(chain.bass.gain, s.bass);
  to(chain.muffle.frequency, muffleHz(s.muffle));
  to(chain.dry.gain, 1 - s.reverb * 0.45);
  to(chain.wet.gain, s.reverb * 0.9);
  to(chain.depth.gain, s.pan * 0.9);
}

function applyVolume() {
  if (!chain) return;
  const v = prefs().volume;
  // the ear hears loudness roughly as the square
  chain.master.gain.setTargetAtTime(v * v, chain.ctx.currentTime, 0.03);
}

/** An equal-power blend: the two together stay as loud as either alone. */
function ramp(g: GainNode, from: number, to: number, seconds: number) {
  if (!chain) return;
  const now = chain.ctx.currentTime;
  const p = g.gain;
  if (typeof p.cancelAndHoldAtTime === "function") p.cancelAndHoldAtTime(now);
  else p.cancelScheduledValues(now);
  if (seconds <= 0.02) {
    p.setValueAtTime(to, now);
    return;
  }
  const n = 64;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    curve[i] = to > from ? from + (to - from) * Math.sin((x * Math.PI) / 2) : to + (from - to) * Math.cos((x * Math.PI) / 2);
  }
  try {
    p.setValueCurveAtTime(curve, now, seconds);
  } catch {
    p.setValueAtTime(from, now);
    p.linearRampToValueAtTime(to, now + seconds);
  }
}

/* ------------------------------------------------------------------ decks */

function deck(i: number): Deck {
  if (decks[i]) return decks[i];
  const el = new Audio();
  allowFirstPlay(el);
  // served from music.localhost: without CORS, Web Audio would hear silence
  el.crossOrigin = "anonymous";
  el.preload = "auto";
  el.preservesPitch = false;
  const d: Deck = { el, gain: null, id: null, gen: 0 };
  const mine = () => decks[active] === d;

  el.addEventListener("playing", () => {
    if (!mine()) return;
    live.playing = true;
    live.error = null;
    live.misses = 0;
    // one thing plays at a time: the radio steps aside
    if (radioOn()) handleRadio({ type: "stop" });
    changed();
  });
  el.addEventListener("pause", () => {
    if (!mine() || el.ended) return;
    live.playing = false;
    setPrefs({ position: el.currentTime });
    changed();
  });
  el.addEventListener("seeked", () => mine() && changed());
  el.addEventListener("durationchange", () => mine() && changed());
  el.addEventListener("ratechange", () => mine() && changed());
  let savedAt = 0;
  el.addEventListener("timeupdate", () => {
    if (!mine()) return;
    maybeCrossfade(d);
    const now = Date.now();
    if (now - savedAt > SAVE_EVERY_MS) {
      savedAt = now;
      setPrefs({ position: el.currentTime });
    }
  });
  el.addEventListener("ended", () => {
    if (mine()) onEnded(d);
    else hang(d);
  });
  el.addEventListener("error", () => {
    // clearing the source on stop fires an error of its own; that one is ours
    if (!el.getAttribute("src")) return;
    if (mine()) onError();
    else hang(d);
  });

  decks[i] = d;
  plug(d);
  return d;
}

/** Stop a deck and let go of its file. */
function hang(d: Deck) {
  d.gen++;
  d.el.pause();
  d.el.removeAttribute("src");
  d.el.load();
  d.id = null;
  if (d.gain && chain) d.gain.gain.setValueAtTime(0, chain.ctx.currentTime);
}

/**
 * Puts the song at `index` on the other deck and blends over to it in `fade`
 * seconds (0: a cut). `at` is where in the song to start.
 */
function start(index: number, fade: number, at = 0, play = true) {
  const p = prefs();
  const id = p.queue[index];
  if (id == null) return stop();
  const c = ensureChain();
  void c.ctx.resume().catch(() => {});

  const from = deck(active);
  const to = deck(1 - active);
  const blending = fade > 0 && play && !!from.id && !from.el.paused;

  if (from.id != null) {
    if (blending && from.gain) {
      ramp(from.gain, from.gain.gain.value, 0, fade);
      const gen = from.gen;
      setTimeout(() => from.gen === gen && decks[active] !== from && hang(from), fade * 1000 + 150);
    } else hang(from);
  }

  to.gen++;
  to.id = id;
  to.el.src = trackUrl(id);
  to.el.currentTime = at;
  const rate = soundOf(effectNow(), p.custom).rate;
  to.el.defaultPlaybackRate = rate;
  to.el.playbackRate = rate;
  if (to.gain) ramp(to.gain, 0, 1, blending ? fade : 0.02);
  active = 1 - active;

  setPrefs({ index, position: at });
  live.error = null;
  if (play) {
    live.playing = true;
    to.el.play().catch((e: unknown) => {
      // a newer start or a pause interrupting this one is not a failure
      if (e instanceof DOMException && e.name === "AbortError") return;
      if (decks[active] === to) onError();
    });
  } else live.playing = false;
  changed();
}

function stop() {
  for (const d of decks) hang(d);
  live.playing = false;
  changed();
}

/** The song after this one when it ends by itself, or null at the end of the queue. */
function nextIndex(): number | null {
  const { queue, index, repeat } = prefs();
  if (!queue.length) return null;
  if (index + 1 < queue.length) return index + 1;
  return repeat === "all" ? 0 : null;
}

function maybeCrossfade(d: Deck) {
  const fade = fadeNow();
  if (fade <= 0 || !live.playing) return;
  const el = d.el;
  if (!Number.isFinite(el.duration) || el.duration < fade * SHORT_SONG) return;
  const left = (el.duration - el.currentTime) / (el.playbackRate || 1);
  if (left > fade) return;
  const next = nextIndex();
  if (next == null) return;
  start(next, Math.max(0.5, left));
}

function onEnded(d: Deck) {
  if (prefs().repeat === "one") {
    d.el.currentTime = 0;
    void d.el.play().catch(() => {});
    return;
  }
  const next = nextIndex();
  if (next == null) {
    hang(d);
    live.playing = false;
    setPrefs({ position: 0 });
    changed();
    return;
  }
  start(next, 0);
}

function onError() {
  live.error = t("Couldn’t play this song");
  live.misses++;
  const { queue } = prefs();
  const next = nextIndex();
  if (next != null && live.misses < queue.length) start(next, 0);
  else {
    for (const d of decks) hang(d);
    live.playing = false;
    changed();
  }
}

/** Pause, from anywhere — the radio calls this when it starts. */
export function pausePlayer() {
  const d = decks[active];
  if (d && !d.el.paused) d.el.pause();
}

/* ------------------------------------------------------------------ state */

function current(): PlayerState {
  const p = prefs();
  const d = decks[active];
  const loaded = d?.id != null;
  const id = loaded ? d!.id : (p.queue[p.index] ?? null);
  const song = info(id);
  const el = d?.el;
  const dur = loaded && el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : (song?.secs ?? 0);
  return {
    current: song,
    playing: live.playing,
    positionSec: loaded && el ? el.currentTime : p.position,
    at: Date.now(),
    rate: live.playing && el ? el.playbackRate : 0,
    durationSec: dur,
    queue: p.queue,
    index: p.index,
    playlistId: p.playlistId,
    shuffle: p.shuffle,
    repeat: p.repeat,
    volume: p.volume,
    crossfade: p.crossfade,
    effect: p.effect,
    custom: p.custom,
    listCrossfade: live.listFade,
    listEffect: live.listEffect,
    error: live.error,
  };
}

let smtcShown = false;

/** Tell every window, and Windows' media controls, how things are now. */
function changed() {
  if (!isTauri()) return;
  const s = current();
  void import("@tauri-apps/api/event").then(({ emit }) => emit(PLAYER_EVT.state, s));

  const song = s.current;
  if (song && (s.playing || smtcShown)) {
    smtcShown = true;
    void musicSmtcUpdate({
      title: song.title,
      artist: song.artist,
      album: song.album,
      art: song.art,
      playing: s.playing,
      position: s.positionSec,
      duration: s.durationSec,
      canPrev: s.queue.length > 0,
      canNext: s.queue.length > 1 || s.repeat !== "off",
    }).catch(() => {});
  } else if (!song && smtcShown) {
    smtcShown = false;
    void musicSmtcClear().catch(() => {});
  }
}

/* --------------------------------------------------------------- commands */

const clampVol = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0.8));
const nextRepeat = (r: Repeat): Repeat => (r === "off" ? "all" : r === "all" ? "one" : "off");
const shuffled = (ids: number[]) => smartShuffle(ids, (id) => shuffleGroup(tracks.get(id)));

/** A new queue, played from `startAt`; shuffled after that song if shuffle is on. */
function playIds(ids: number[], startAt = 0, playlist: Playlist | null = null) {
  if (!ids.length) return;
  const p = prefs();
  const first = Math.min(Math.max(0, startAt), ids.length - 1);
  let queue = ids;
  let index = first;
  if (p.shuffle) {
    queue = [ids[first], ...shuffled(ids.filter((_, i) => i !== first))];
    index = 0;
  }
  live.listFade = playlist?.crossfade ?? null;
  live.listEffect = playlist?.effect ?? null;
  setPrefs({ queue, order: ids, index, playlistId: playlist?.id ?? null });
  applySound();
  start(index, live.playing ? SKIP_FADE : 0);
}

function enqueue(ids: number[], next: boolean) {
  const p = prefs();
  if (!ids.length) return;
  if (!p.queue.length) return playIds(ids);
  const at = next ? p.index + 1 : p.queue.length;
  const queue = [...p.queue.slice(0, at), ...ids, ...p.queue.slice(at)];
  setPrefs({ queue, order: [...p.order, ...ids] });
  changed();
}

function unqueue(index: number) {
  const p = prefs();
  if (index < 0 || index >= p.queue.length) return;
  const id = p.queue[index];
  const queue = p.queue.filter((_, i) => i !== index);
  const at = p.order.indexOf(id);
  const order = at < 0 ? p.order : p.order.filter((_, i) => i !== at);
  if (!queue.length) {
    setPrefs({ queue, order, index: -1, position: 0, playlistId: null });
    return stop();
  }
  if (index < p.index) {
    setPrefs({ queue, order, index: p.index - 1 });
    return changed();
  }
  if (index > p.index) {
    setPrefs({ queue, order });
    return changed();
  }
  // the one playing: the next takes its place
  const wasPlaying = live.playing;
  setPrefs({ queue, order });
  start(Math.min(index, queue.length - 1), wasPlaying ? SKIP_FADE : 0, 0, wasPlaying);
}

function move(index: number, by: -1 | 1) {
  const p = prefs();
  const to = index + by;
  if (index < 0 || to < 0 || to >= p.queue.length) return;
  const queue = [...p.queue];
  [queue[index], queue[to]] = [queue[to], queue[index]];
  const cur = p.index === index ? to : p.index === to ? index : p.index;
  setPrefs({ queue, index: cur, order: p.shuffle ? p.order : queue });
  changed();
}

function resume() {
  const d = decks[active];
  if (d?.id != null) {
    void ensureChain().ctx.resume().catch(() => {});
    void d.el.play().catch(() => onError());
    return;
  }
  const p = prefs();
  if (!p.queue.length) return;
  // after a restart nothing is loaded yet: pick up where it was
  start(Math.max(0, p.index), 0, p.index >= 0 ? p.position : 0);
}

export function handlePlayer(cmd: PlayerCmd) {
  const p = prefs();
  const d = decks[active];
  switch (cmd.type) {
    case "play":
      return playIds(cmd.ids.filter((id) => tracks.has(id) || !tracks.size), cmd.start, cmd.playlistId != null ? (playlists.get(cmd.playlistId) ?? null) : null);
    case "playPlaylist": {
      const pl = playlists.get(cmd.id);
      if (!pl) return;
      if (cmd.shuffle && !p.shuffle) setPrefs({ shuffle: true });
      const ids = pl.tracks.filter((id) => tracks.has(id));
      return playIds(ids, cmd.shuffle ? Math.floor(Math.random() * ids.length) : 0, pl);
    }
    case "toggle":
      return live.playing ? pausePlayer() : resume();
    case "pause":
      return pausePlayer();
    case "resume":
      return resume();
    case "next": {
      if (!p.queue.length) return;
      const n = nextIndex() ?? 0;
      return start(n, live.playing ? SKIP_FADE : 0, 0, live.playing || d?.id == null);
    }
    case "prev": {
      if (!p.queue.length) return;
      if (d?.id != null && d.el.currentTime > RESTART_AFTER) {
        d.el.currentTime = 0;
        return;
      }
      const n = p.index > 0 ? p.index - 1 : p.repeat === "all" ? p.queue.length - 1 : 0;
      return start(n, live.playing ? SKIP_FADE : 0, 0, live.playing || d?.id == null);
    }
    case "seek":
      if (d?.id != null) d.el.currentTime = Math.max(0, cmd.sec);
      else {
        setPrefs({ position: Math.max(0, cmd.sec) });
        changed();
      }
      return;
    case "jump":
      if (cmd.index >= 0 && cmd.index < p.queue.length) start(cmd.index, live.playing ? SKIP_FADE : 0);
      return;
    case "enqueue":
      return enqueue(cmd.ids, !!cmd.next);
    case "unqueue":
      return unqueue(cmd.index);
    case "move":
      return move(cmd.index, cmd.by);
    case "clear":
      setPrefs({ queue: [], order: [], index: -1, position: 0, playlistId: null });
      live.listFade = live.listEffect = null;
      return stop();
    case "shuffle": {
      const on = !p.shuffle;
      const id = p.queue[p.index];
      if (on) {
        const rest = p.queue.filter((_, i) => i !== p.index);
        const queue = id == null ? shuffled(rest) : [id, ...shuffled(rest)];
        setPrefs({ shuffle: true, order: p.order.length ? p.order : p.queue, queue, index: id == null ? -1 : 0 });
      } else {
        const order = p.order.length ? p.order : p.queue;
        setPrefs({ shuffle: false, queue: order, index: id == null ? -1 : Math.max(0, order.indexOf(id)) });
      }
      return changed();
    }
    case "repeat":
      setPrefs({ repeat: nextRepeat(p.repeat) });
      return changed();
    case "volume":
      setPrefs({ volume: clampVol(cmd.volume) });
      applyVolume();
      return changed();
    case "crossfade":
      setPrefs({ crossfade: Math.min(MAX_CROSSFADE, Math.max(0, Math.round(cmd.seconds * 2) / 2)) });
      live.listFade = null;
      return changed();
    case "effect":
      setPrefs({ effect: cmd.effect, custom: cmd.custom ? tidySound({ ...p.custom, ...cmd.custom }) : p.custom });
      live.listEffect = null;
      applySound();
      return changed();
    case "rescan":
      return void musicScan(useApp.getState().settings.musicFolders).catch(() => {});
  }
}

/* ----------------------------------------------------------------- mount */

async function loadLibrary() {
  const [t, l] = await Promise.all([musicTracks(), musicPlaylists()]);
  tracks = new Map(t.map((x) => [x.id, x]));
  playlists = new Map(l.map((x) => [x.id, x]));
  changed();
}

/** Songs opened from Explorer: the first of a batch plays, the rest join it. */
let lastOpen = 0;
function opened(ids: number[]) {
  if (!ids.length) return;
  const now = Date.now();
  const batch = now - lastOpen < BATCH_MS;
  lastOpen = now;
  void loadLibrary()
    .catch(() => {})
    .then(() => (batch ? enqueue(ids, false) : playIds(ids)));
}

/** How long after start-up the folders are looked through, so it does not slow the start. */
const SCAN_AFTER_MS = 4000;

/**
 * Mounted once, in the manager's runtime: takes commands from the other
 * windows and from Windows' media keys, answers their hellos, plays what
 * Explorer opens, and keeps the library in step with the chosen folders.
 */
export function usePlayerHost() {
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    const offs: (() => void)[] = [];
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      const subs = await Promise.all([
        listen<PlayerCmd>(PLAYER_EVT.cmd, (e) => handlePlayer(e.payload)),
        listen(PLAYER_EVT.hello, () => changed()),
        listen<number[]>(PLAYER_EVT.open, (e) => opened(e.payload)),
        listen(MUSIC_EVT.changed, () => void loadLibrary().catch(() => {})),
      ]);
      if (!alive) return subs.forEach((off) => off());
      offs.push(...subs);
      await loadLibrary().catch(() => {});
      // anything opened before this was listening
      opened(await musicTakePending().catch(() => []));
    });

    // the folders: looked through soon after start-up, and again whenever they change
    const scanNow = () => void musicScan(useApp.getState().settings.musicFolders).catch(() => {});
    const first = setTimeout(scanNow, SCAN_AFTER_MS);
    const unStore = useApp.subscribe((s, prev) => {
      if (s.settings.musicFolders !== prev.settings.musicFolders) scanNow();
    });

    // the place in the song survives quitting from the tray
    const keep = () => {
      const d = decks[active];
      if (d?.id != null) setPrefs({ position: d.el.currentTime });
    };
    window.addEventListener("pagehide", keep);

    return () => {
      alive = false;
      clearTimeout(first);
      unStore();
      window.removeEventListener("pagehide", keep);
      offs.forEach((off) => off());
    };
  }, []);
}
