import { useCallback, useEffect, useRef, useState } from "react";
import { usePageVisible } from "./visibility";

/** How often the time is still read while the tile is covered. */
const COVERED_MS = 60_000;

/**
 * The current time, re-read on an interval — once a minute at most while the
 * window is covered, which keeps a clock right under a see-through one.
 * Coming back into view catches up immediately so the tile is never caught
 * showing a stale minute.
 */
export function useNow(ms = 1000) {
  const visible = usePageVisible();
  const [now, setNow] = useState(() => new Date());
  const wasHidden = useRef(false);

  useEffect(() => {
    if (visible && wasHidden.current) setNow(new Date());
    wasHidden.current = !visible;
    const t = setInterval(() => setNow(new Date()), visible ? ms : Math.max(ms, COVERED_MS));
    return () => clearInterval(t);
  }, [ms, visible]);

  return now;
}

function read<T>(key: string, initial: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : initial;
  } catch {
    return initial;
  }
}

function write<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota, or private mode — the widget still works, it just forgets */
  }
}

/**
 * Local, persisted piece of widget state.
 *
 * Writes are debounced: the notes widget re-serialises its whole body on every
 * keystroke otherwise. Anything still pending is flushed on unmount and on
 * `pagehide`, so closing a widget mid-sentence does not lose the sentence.
 * A write to the same key from another window is picked up as it lands.
 */
export function useLocal<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => read(key, initial));
  const latest = useRef(v);
  const stored = useRef(v);

  useEffect(() => {
    latest.current = v;
    // also skips the pointless write on mount, when the two already agree
    if (Object.is(v, stored.current)) return;
    const t = setTimeout(() => {
      write(key, v);
      stored.current = v;
    }, 250);
    return () => clearTimeout(t);
  }, [key, v]);

  /** Take whatever is stored now — another window (quick capture) wrote it. */
  const reload = useCallback(() => {
    const next = read(key, latest.current);
    stored.current = next;
    latest.current = next;
    setV(next);
  }, [key]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) reload();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key, reload]);

  useEffect(() => {
    const flush = () => {
      if (Object.is(latest.current, stored.current)) return;
      write(key, latest.current);
      stored.current = latest.current;
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [key]);

  return [v, setV, reload] as const;
}
