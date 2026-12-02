import { useEffect, useRef, useState } from "react";
import { fetchLyrics, type LyricLine, type Lyrics, type MediaNow } from "@/shared/ipc/commands";

/** Anything longer is a mix, a podcast or a film, not a song. */
const LONGEST_SEC = 20 * 60;
/** Players publish a new title a beat before its length; ask once both are in. */
const SETTLE_MS = 400;
const RETRY_MS = 5000;
const TRIES = 3;
/** Lines start moving this early, so they land on the beat rather than after it. */
const LEAD = 0.25;

/**
 * The lyrics of the track named by `key`, looked up once per track; null while
 * there are none. Only something that looks like a song is ever asked about:
 * it needs an artist and a timeline of a song's length.
 */
export function useLyrics(
  key: string | null,
  media: Pick<MediaNow, "title" | "artist" | "durationSec"> | undefined,
  on: boolean,
  load: typeof fetchLyrics = fetchLyrics,
): Lyrics | null {
  const [got, setGot] = useState<{ key: string; lyrics: Lyrics | null } | null>(null);
  const title = media?.title ?? null;
  const artist = media?.artist ?? null;
  const dur = media?.durationSec ?? 0;
  const ask = on && !!key && !!title && !!artist && dur > 0 && dur <= LONGEST_SEC;

  useEffect(() => {
    if (!ask || !key || !title || !artist) return;
    let alive = true;
    let tries = 0;
    let t: ReturnType<typeof setTimeout>;
    const run = async () => {
      try {
        const lyrics = await load(title, artist, dur);
        if (alive) setGot({ key, lyrics: lyrics.lines.length ? lyrics : null });
      } catch {
        // could not be asked, which is not the same as having none
        if (alive && ++tries < TRIES) t = setTimeout(run, RETRY_MS);
      }
    };
    t = setTimeout(run, SETTLE_MS);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // `load` never changes what is being asked for
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, key, title, artist, dur]);

  return ask && got?.key === key ? got.lyrics : null;
}

/** The last line that has started by `sec`, or -1 before the first. */
function indexAt(lines: LyricLine[], sec: number): number {
  let lo = 0;
  let hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((lines[mid].t ?? Infinity) <= sec) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/**
 * Which line is being sung. Read off the playhead on every render — so a seek
 * shows at once — and re-rendered by one timer set for the next line's start,
 * rather than a fast tick that would mostly find nothing new.
 */
export function useLyricIndex(
  lyrics: Lyrics | null,
  positionAt: (now: number) => number,
  running: boolean,
): number {
  const [, bump] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lines = lyrics?.synced ? lyrics.lines : null;
  const pos = lines ? positionAt(Date.now()) + LEAD : 0;
  const index = lines ? indexAt(lines, pos) : -1;

  const next = lines?.[index + 1]?.t ?? null;
  const wait = running && next !== null ? Math.max(30, (next - pos) * 1000 + 15) : null;
  useEffect(() => {
    if (wait === null) return;
    timer.current = setTimeout(() => bump((n) => n + 1), wait);
    return () => clearTimeout(timer.current);
  });

  return index;
}

/** How long a line lasts, in seconds; the last one gets a guess. */
export function lineSeconds(lines: LyricLine[], i: number): number {
  const a = lines[i]?.t;
  const b = lines[i + 1]?.t;
  return a != null && b != null ? Math.max(0.5, b - a) : 5;
}

/** The direction a line reads in, from its first letter. */
export function lineDir(text: string): "rtl" | "ltr" {
  const first = text.match(/\p{L}/u)?.[0] ?? "";
  return /[֐-ࣿיִ-﷿ﹰ-﻿]/.test(first) ? "rtl" : "ltr";
}
