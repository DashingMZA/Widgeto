import { useEffect, useRef, useState } from "react";
import { mediaControl, mediaSeek, type MediaAction, type MediaNow } from "@/shared/ipc/commands";
import { fetchMediaReading, usePlayhead, type MediaReading } from "@/shared/media/playhead";
import { isTauri } from "@/shared/lib/env";
import { useCoverArt } from "@/shared/media/useCoverArt";
import { invoke } from "./bridge";
import { usePoll } from "./usePoll";
import { SAMPLE_ART, SAMPLE_MEDIA } from "./sample";

export interface Track {
  media: MediaNow | undefined;
  /** title + artist; changes exactly when the track does */
  key: string | null;
  art: string | null;
  /** the cover's most vivid colour, when it has one */
  tint: string | null;
  /** best estimate of the playhead, in seconds, at `now` */
  positionAt: (now: number) => number;
  send: (a: MediaAction) => Promise<void>;
  /** jump to `sec`; the playhead moves at once, ahead of the player */
  seek: (sec: number) => void;
}

/**
 * The system media session, as the island needs it: polled, with cover art
 * fetched once per track, and a playhead that keeps moving between polls —
 * Windows only refreshes the timeline when the player feels like it.
 */
export function useIslandMedia(): Track {
  const live = isTauri();
  const [shownAt] = useState(() => Date.now());
  const sampleReading = useRef<MediaReading>({ ...SAMPLE_MEDIA, startedAt: shownAt, readAt: shownAt });
  const { data, refresh } = usePoll(fetchMediaReading, 1500, live, live ? undefined : sampleReading.current);

  // outside the app the sample track still answers its buttons
  const [sample, setSample] = useState({ shuffle: false, repeat: "none" as MediaNow["repeat"] });
  const reading = live || !data ? data : { ...data, ...sample };

  const key = reading?.title ? `${reading.title}\u001f${reading.artist ?? ""}\u001f${reading.app ?? ""}` : null;

  const art = useCoverArt(key, () =>
    live ? invoke<string | null>("media_art") : Promise.resolve(SAMPLE_ART),
  );

  // the same playhead model the Music widget uses, so the two never disagree
  const head = usePlayhead(reading, key);
  const media = reading ? { ...reading, playing: head.playing } : undefined;

  const settle = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => settle.current.forEach(clearTimeout), []);
  // the player needs a beat to report what changed — some (Spotify) a second
  const resync = () => {
    settle.current.forEach(clearTimeout);
    settle.current = [300, 1200].map((ms) => setTimeout(refresh, ms));
  };

  const dur = reading?.durationSec ?? 0;
  const seek = (sec: number) => {
    const to = dur > 0 ? Math.min(dur, Math.max(0, sec)) : Math.max(0, sec);
    const done = head.act(() => ({ pos: to }));
    if (!live) return;
    void mediaSeek(to)
      .catch(() => {
        /* the player refused; the next reading says where it really is */
      })
      .finally(() => {
        done();
        resync();
      });
  };

  const send = async (action: MediaAction) => {
    const done = action === "toggle" ? head.act((cur) => ({ playing: !cur.playing })) : null;
    if (!live) {
      setSample((s) => {
        if (action === "shuffle") return { ...s, shuffle: !s.shuffle };
        if (action === "repeat")
          return { ...s, repeat: s.repeat === "none" ? "list" : s.repeat === "list" ? "track" : "none" };
        return s;
      });
      return;
    }
    try {
      await mediaControl(action);
    } catch {
      /* nothing is playing, or the source refused */
    }
    done?.();
    resync();
  };

  return { media, key, art: art.src, tint: art.tint, positionAt: head.positionAt, send, seek };
}
