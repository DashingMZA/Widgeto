import { useCallback, useEffect, useRef, useState } from "react";
import { REC_EVT, recStatus, type RecSaved, type RecStatus } from "@/shared/ipc/capture";
import { useTauriEvent } from "./bridge";

export const REC_IDLE: RecStatus = { what: null, state: "idle", left: 0, elapsedMs: 0, mic: false, system: false };

/**
 * The recording that is running, if there is one. The native side holds it and
 * says when it changes; in between, the page counts the seconds itself.
 */
export function useRecording(live: boolean, on: { saved: (c: RecSaved) => void; failed: (why: string) => void }) {
  const [seen, setSeen] = useState({ status: REC_IDLE, at: 0 });
  const set = useCallback((status: RecStatus) => setSeen({ status, at: Date.now() }), []);
  const onRef = useRef(on);
  onRef.current = on;

  useTauriEvent<RecStatus>(REC_EVT.state, set);
  useTauriEvent<RecSaved>(REC_EVT.saved, (c) => onRef.current.saved(c));
  useTauriEvent<string>(REC_EVT.failed, (why) => onRef.current.failed(why));
  useEffect(() => {
    // the island may have been reloaded half-way through one
    if (live) void recStatus().then(set, () => {});
  }, [live, set]);

  const { status, at } = seen;
  const elapsed = useCallback(
    (now: number) =>
      (status.elapsedMs + (status.state === "recording" ? Math.max(0, now - at) : 0)) / 1000,
    [status, at],
  );
  return { status, active: status.state !== "idle", elapsed, set };
}

export type Recording = ReturnType<typeof useRecording>;
