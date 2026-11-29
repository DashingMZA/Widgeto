import { useRef, useState } from "react";
import { fetchMedia, type MediaNow } from "@/shared/ipc/commands";

/**
 * One window's view of the playhead, shared by the Music widget and the
 * island so the two always move the same way.
 *
 * The native side already does the hard part: it carries the position
 * forward to the moment it was read, and after a seek or play/pause from any
 * window it answers with what was asked for until the player confirms it.
 * What is left here is the in-between:
 *
 * - between polls, the playhead runs on from the last reading;
 * - a seek or play/pause made in *this* window shows at once, and is held
 *   until a reading *requested after the command finished* arrives — a poll
 *   already in flight when the user let go still describes the old spot;
 * - small disagreements are not chased. A reading a little behind where the
 *   bar already is (a player that republishes its position lazily) would
 *   make the bar tick backwards, so only a real jump re-anchors it.
 */

/** A media reading with when it was asked for and when it answered. */
export type MediaReading = MediaNow & { startedAt: number; readAt: number };

/** `fetchMedia`, stamped with when the request went out and came back. */
export async function fetchMediaReading(): Promise<MediaReading> {
  const startedAt = Date.now();
  const m = await fetchMedia();
  return { ...m, startedAt, readAt: Date.now() };
}

/** How far behind the bar a reading may be before the bar goes back to it. */
const BEHIND = 3;
/** How far ahead before the bar jumps forward to it. */
const AHEAD = 1;

interface Anchor {
  pos: number;
  at: number;
  playing: boolean;
  key: string | null;
}

interface Hold {
  pos: number;
  at: number;
  playing: boolean;
  /** set once the command has finished; readings requested after it win */
  doneAt: number | null;
}

export class Playhead {
  private anchor: Anchor | null = null;
  private hold: Hold | null = null;
  private lastRead = -1;
  private dur = 0;

  /** Take in a reading. Idempotent, so it is safe to call on every render. */
  ingest(r: { pos: number | null; dur: number | null; playing: boolean; key: string | null; startedAt: number; readAt: number }) {
    if (r.readAt === this.lastRead) return;
    this.lastRead = r.readAt;
    this.dur = r.dur ?? 0;

    const fresh: Anchor = { pos: r.pos ?? 0, at: r.readAt, playing: r.playing, key: r.key };
    if (this.hold) {
      const h = this.hold;
      if (r.key === this.anchor?.key && (h.doneAt === null || r.startedAt < h.doneAt)) return;
      this.hold = null;
      // the native side reports what was asked for until confirmed, so this
      // reading is the truth; take it as it is
      this.anchor = fresh;
      return;
    }

    const a = this.anchor;
    if (!a || a.key !== r.key || a.playing !== r.playing || !r.playing || r.pos === null) {
      this.anchor = fresh;
      return;
    }
    const predicted = a.pos + (r.readAt - a.at) / 1000;
    const off = (r.pos ?? 0) - predicted;
    if (off > AHEAD || off < -BEHIND) this.anchor = fresh;
  }

  private clamp(v: number) {
    return this.dur > 0 ? Math.min(this.dur, Math.max(0, v)) : Math.max(0, v);
  }

  /** Best estimate of the playhead at `now`, in seconds. */
  positionAt(now: number): number {
    const b = this.hold ?? this.anchor;
    if (!b) return 0;
    return this.clamp(b.pos + (b.playing ? Math.max(0, now - b.at) / 1000 : 0));
  }

  get playing(): boolean {
    return (this.hold ?? this.anchor)?.playing ?? false;
  }

  /**
   * Show the result of a command at once. Returns `done`, to call when the
   * command has finished (whether or not it worked): from then on the next
   * reading takes over again.
   */
  act(patch: (cur: { pos: number; playing: boolean }) => Partial<{ pos: number; playing: boolean }>) {
    const now = Date.now();
    const cur = { pos: this.positionAt(now), playing: this.playing };
    const next = { ...cur, ...patch(cur) };
    const hold: Hold = { pos: this.clamp(next.pos), playing: next.playing, at: now, doneAt: null };
    this.hold = hold;
    return () => {
      if (this.hold === hold) hold.doneAt = Date.now();
    };
  }
}

/**
 * A `Playhead` fed by `reading`, re-rendering the caller whenever it acts.
 * `key` names the track, so a hold never outlives the song it was for.
 */
export function usePlayhead(reading: MediaReading | undefined, key: string | null) {
  const ref = useRef<Playhead>(null);
  ref.current ??= new Playhead();
  const ph = ref.current;
  const [, bump] = useState(0);

  if (reading) {
    ph.ingest({
      pos: reading.positionSec,
      dur: reading.durationSec,
      playing: reading.playing,
      key,
      startedAt: reading.startedAt,
      readAt: reading.readAt,
    });
  }

  return {
    positionAt: (now: number) => ph.positionAt(now),
    playing: ph.playing,
    /** see `Playhead.act`; also re-renders now and when done */
    act: (patch: Parameters<Playhead["act"]>[0]) => {
      const done = ph.act(patch);
      bump((n) => n + 1);
      return () => {
        done();
        bump((n) => n + 1);
      };
    },
  };
}
