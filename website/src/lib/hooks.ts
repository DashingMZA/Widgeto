import { useEffect, useRef, useState } from "react";
import { useInterval, useLive } from "./live";

/** The current time, re-read every `ms` while the section is on screen. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  const live = useLive();
  // catch up straight away when the section comes back into view
  useEffect(() => {
    if (live) setNow(new Date());
  }, [live]);
  useInterval(() => setNow(new Date()), ms);
  return now;
}

/** A number that wanders around `start`, staying inside [min, max]. */
export function useDrift(start: number, step: number, min: number, max: number, ms = 1400) {
  const [v, setV] = useState(start);
  useInterval(() => {
    setV((x) => Math.min(max, Math.max(min, x + (Math.random() - 0.5) * 2 * step)));
  }, ms);
  return v;
}

/** The last `n` values of a wandering number, newest last. */
export function useHistory(n: number, gen: () => number, ms = 900) {
  const genRef = useRef(gen);
  genRef.current = gen;
  const [xs, setXs] = useState(() => Array.from({ length: n }, () => genRef.current()));
  useInterval(() => setXs((p) => [...p.slice(1), genRef.current()]), ms);
  return xs;
}

export const pad = (n: number) => String(n).padStart(2, "0");
