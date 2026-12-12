import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Polls `fn` every `ms` while `active`, chaining timeouts so a slow call never
 * stacks up behind itself. Errors keep the last good value and are reported
 * beside it; the next try then comes after `retryMs`. Deliberately not
 * TanStack Query: the island is one small window with four feeds, and the
 * query client would be most of its bundle.
 *
 * `key` names what is being fetched (the weather's city, say). When it
 * changes, the poll starts over at once and the old value is dropped — it
 * belongs to something else now — instead of lingering until the next tick,
 * which for a slow feed can be many minutes away.
 */
export function usePoll<T>(
  fn: () => Promise<T>,
  ms: number,
  active = true,
  fallback?: T,
  key?: unknown,
  retryMs = ms,
) {
  const [data, setData] = useState<T | undefined>(fallback);
  const [error, setError] = useState<unknown>(null);
  // only ever set after a failure, so a healthy poll renders nothing extra
  const [retrying, setRetrying] = useState(false);
  const failedRef = useRef(false);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const fallbackRef = useRef(fallback);
  fallbackRef.current = fallback;
  const [nonce, setNonce] = useState(0);
  const keyRef = useRef(key);

  useEffect(() => {
    if (!active) return;
    if (!Object.is(keyRef.current, key)) {
      keyRef.current = key;
      setData(fallbackRef.current);
      setError(null);
      failedRef.current = false;
    }
    let alive = true;
    let t: ReturnType<typeof setTimeout>;
    const run = async () => {
      if (failedRef.current) setRetrying(true);
      let wait = ms;
      try {
        const v = await fnRef.current();
        if (!alive) return;
        setData(v);
        setError(null);
        failedRef.current = false;
      } catch (e) {
        if (!alive) return;
        // keep what we had
        setError(e);
        failedRef.current = true;
        wait = retryMs;
      }
      setRetrying(false);
      t = setTimeout(run, wait);
    };
    void run();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [ms, active, nonce, key, retryMs]);

  /** fetch again now, e.g. right after a media button */
  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error, retrying, refresh };
}

/** `value`, once it has stopped changing for `ms` — so typing a city name fetches once, not per key. */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (Object.is(value, settled)) return;
    // nothing settled yet (the island's first config): take it straight away
    const t = setTimeout(() => setSettled(value), settled == null ? 0 : ms);
    return () => clearTimeout(t);
  }, [value, settled, ms]);
  return settled;
}

/**
 * While nothing shows or counts seconds, how often the time is read anyway.
 * Not a whole minute: after the PC has slept, a timer picks up where it
 * stopped, and a reminder should not wait out the rest of a long one.
 */
const IDLE_MS = 10_000;

/**
 * The island's one clock. Everything it draws hangs off this, so it reads the
 * time only as often as something needs it: every second while `until` is told
 * so, otherwise every ten, and always at `next`, the moment something is due.
 * Both fall on the wall clock's own seconds, so a minute turns when it should.
 */
export function useClock() {
  const [now, setNow] = useState(() => Date.now());
  const plan = useRef({ seconds: false, next: Infinity });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const arm = useCallback(() => {
    clearTimeout(timer.current);
    const at = Date.now();
    const { seconds, next } = plan.current;
    const step = seconds ? 1000 : IDLE_MS;
    const wait = Math.min(step - (at % step), Math.max(0, next - at)) + 5;
    timer.current = setTimeout(() => {
      setNow(Date.now());
      arm();
    }, wait);
  }, []);

  useEffect(() => {
    arm();
    return () => clearTimeout(timer.current);
  }, [arm]);

  const until = useCallback(
    (seconds: boolean, next: number) => {
      const was = plan.current;
      if (was.seconds === seconds && was.next === next) return;
      plan.current = { seconds, next };
      // what starts counting now must not start from a time ten seconds old
      if (seconds && !was.seconds) setNow(Date.now());
      arm();
    },
    [arm],
  );

  return { now, until };
}
