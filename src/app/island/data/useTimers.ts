import { useCallback, useEffect, useRef, useState } from "react";
import { uid } from "@/shared/lib/math";

/** One countdown, kept against a wall-clock end so it survives a restart, like the focus timer. */
export interface Countdown {
  id: string;
  /** seconds it was set for */
  total: number;
  /** when it ends while running; null while paused */
  endAt: number | null;
  /** seconds left while paused */
  left: number;
}

interface Watch {
  /** when the current run started; null while stopped */
  startAt: number | null;
  /** ms counted in earlier runs */
  acc: number;
  /** elapsed ms at each lap, newest last */
  laps: number[];
}

interface Saved {
  timers: Countdown[];
  watch: Watch;
}

const KEY = "widgeto.island.timers";
/** More than this is a list nobody can read in a pill-sized panel. */
export const MAX_TIMERS = 4;
const MAX_LAPS = 20;

const EMPTY: Saved = { timers: [], watch: { startAt: null, acc: 0, laps: [] } };

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    if (s && Array.isArray(s.timers) && s.watch) return s;
  } catch {
    /* fall through */
  }
  return EMPTY;
}

// never below what was counted before: the island's clock ticks once a second,
// so just after Start the time it passes in can be a moment before `startAt`
const elapsedAt = (w: Watch, at: number) => w.acc + (w.startAt !== null ? Math.max(0, at - w.startAt) : 0);

export const leftOf = (c: Countdown, now: number) =>
  c.endAt !== null ? Math.max(0, Math.ceil((c.endAt - now) / 1000)) : c.left;

/**
 * Kitchen timers and a stopwatch for the Focus tab, beside the focus timer.
 * Several countdowns can run at once; each one that runs out calls `onDone`
 * with how long it was set for. `tenths` is whether the stopwatch's own face
 * is showing: the pill only counts its seconds.
 */
export function useTimers(now: number, tenths: boolean, onDone: (seconds: number) => void) {
  const [s, setS] = useState<Saved>(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* private storage */
    }
  }, [s]);

  // a stopwatch being watched wants tenths; countdowns are fine with the island's own second
  const [fine, setFine] = useState(now);
  const watchRunning = s.watch.startAt !== null;
  useEffect(() => {
    if (!watchRunning || !tenths) return;
    const t = setInterval(() => setFine(Date.now()), 100);
    return () => clearInterval(t);
  }, [watchRunning, tenths]);

  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  // run out: take it off the list and say so, once each. This runs again
  // before the list has been updated (React runs a fresh window's effects
  // twice in development), so what has been announced is remembered apart.
  const announced = useRef(new Set<string>());
  useEffect(() => {
    const over = s.timers.filter((c) => c.endAt !== null && c.endAt <= now);
    if (!over.length) return;
    setS((p) => ({ ...p, timers: p.timers.filter((c) => !over.some((o) => o.id === c.id)) }));
    for (const c of over) {
      if (announced.current.has(c.id)) continue;
      announced.current.add(c.id);
      doneRef.current(c.total);
    }
  }, [now, s.timers]);

  const add = useCallback((minutes: number) => {
    const total = Math.round(minutes * 60);
    setS((p) =>
      p.timers.length >= MAX_TIMERS
        ? p
        : { ...p, timers: [...p.timers, { id: uid(), total, endAt: Date.now() + total * 1000, left: total }] },
    );
  }, []);

  const toggle = useCallback((id: string) => {
    setS((p) => ({
      ...p,
      timers: p.timers.map((c) => {
        if (c.id !== id) return c;
        if (c.endAt !== null) return { ...c, endAt: null, left: leftOf(c, Date.now()) };
        return { ...c, endAt: Date.now() + c.left * 1000 };
      }),
    }));
  }, []);

  const remove = useCallback((id: string) => {
    setS((p) => ({ ...p, timers: p.timers.filter((c) => c.id !== id) }));
  }, []);

  /* ------------------------------------------------------------ stopwatch */

  const watchMs = elapsedAt(s.watch, watchRunning ? Math.max(fine, now) : now);

  const watchToggle = useCallback(() => {
    setS((p) => {
      const at = Date.now();
      const w = p.watch;
      return w.startAt !== null
        ? { ...p, watch: { ...w, startAt: null, acc: elapsedAt(w, at) } }
        : { ...p, watch: { ...w, startAt: at } };
    });
  }, []);

  const watchReset = useCallback(() => setS((p) => ({ ...p, watch: EMPTY.watch })), []);

  const lap = useCallback(() => {
    setS((p) => {
      if (p.watch.startAt === null) return p;
      const laps = [...p.watch.laps, elapsedAt(p.watch, Date.now())].slice(-MAX_LAPS);
      return { ...p, watch: { ...p.watch, laps } };
    });
  }, []);

  // the countdown ending soonest, for the pill
  const running = s.timers.filter((c) => c.endAt !== null).sort((a, b) => a.endAt! - b.endAt!);
  const soonest = running[0] ?? null;

  return {
    timers: s.timers,
    add,
    toggle,
    remove,
    soonest,
    watch: {
      ms: watchMs,
      running: watchRunning,
      /** started, or stopped part-way with time on it */
      active: watchRunning || s.watch.acc > 0,
      laps: s.watch.laps,
      toggle: watchToggle,
      reset: watchReset,
      lap,
    },
  };
}

export type Timers = ReturnType<typeof useTimers>;
