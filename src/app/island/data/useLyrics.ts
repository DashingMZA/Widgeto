import { useCallback, useState } from "react";
import type { Lyrics } from "@/shared/ipc/commands";
import { isTauri } from "@/shared/lib/env";
import { lineDir, lineSeconds, useLyricIndex, useLyrics } from "@/shared/media/useLyrics";
import { SAMPLE_LYRICS } from "./sample";
import type { Track } from "./useMedia";

/** The line being sung, as the pill shows it. */
export interface SungLine {
  key: string;
  text: string;
  dir: "rtl" | "ltr";
  seconds: number;
}

export interface IslandLyrics {
  /** null while there are none */
  found: Lyrics | null;
  index: number;
  /** null between lines, and while paused */
  line: SungLine | null;
  /** showing in the open panel */
  open: boolean;
  toggle: () => void;
}

/** Remembered across restarts, like the tuck. */
const HIDE_KEY = "widgeto.island.lyricsHidden";
const readHidden = () => {
  try {
    return localStorage.getItem(HIDE_KEY) === "1";
  } catch {
    return false;
  }
};

const sample = () => Promise.resolve(SAMPLE_LYRICS);

/** Lyrics for the island's track: the current line for the pill, all of them for the panel. */
export function useIslandLyrics(track: Track, on: boolean, seen: boolean): IslandLyrics {
  const found = useLyrics(track.key, track.media, on, isTauri() ? undefined : sample);
  const playing = !!track.media?.playing;
  const index = useLyricIndex(found, track.positionAt, playing && seen);

  const [hidden, setHidden] = useState(readHidden);
  const toggle = useCallback(() => {
    const next = !hidden;
    setHidden(next);
    try {
      localStorage.setItem(HIDE_KEY, next ? "1" : "0");
    } catch {
      /* storage unavailable: it just won't be remembered */
    }
  }, [hidden]);

  const text = found?.synced && playing ? found.lines[index]?.text : undefined;
  const line: SungLine | null =
    found && text
      ? { key: `${track.key}#${index}`, text, dir: lineDir(text), seconds: lineSeconds(found.lines, index) }
      : null;

  return { found, index, line, open: !!found && !hidden, toggle };
}
