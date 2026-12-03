import { useCallback, useRef } from "react";

/**
 * Calls `write` with the latest value only: however fast a slider moves, at
 * most one call is in flight, and the next one carries where it is by then.
 */
export function useCoalesced<T>(write: (value: T) => Promise<unknown>) {
  const fn = useRef(write);
  fn.current = write;
  const pending = useRef<{ value: T } | null>(null);
  const busy = useRef(false);
  return useCallback((value: T) => {
    pending.current = { value };
    if (busy.current) return;
    busy.current = true;
    void (async () => {
      while (pending.current) {
        const next = pending.current.value;
        pending.current = null;
        try {
          await fn.current(next);
        } catch {
          /* the device or the program is gone */
        }
      }
      busy.current = false;
    })();
  }, []);
}
