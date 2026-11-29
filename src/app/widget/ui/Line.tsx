import { useRef } from "react";

/**
 * Hairline progress line, as under the album art.
 *
 * Small steps glide linearly over `glideMs`, so a playhead ticked once a
 * second moves continuously instead of hopping. A big jump — a new track, a
 * seek — snaps, rather than sweeping back across the whole bar.
 */
export function Line({ value, accent, glideMs = 500 }: { value: number; accent?: string; glideMs?: number }) {
  const pct = Math.min(100, Math.max(0, value));
  const prev = useRef(pct);
  const jump = Math.abs(pct - prev.current) > 5;
  prev.current = pct;
  const transition = jump ? "none" : `${glideMs}ms linear`;
  return (
    <div className="relative h-[2px] w-full rounded-full">
      <div className="absolute inset-0 rounded-full opacity-25" style={{ background: "currentColor" }} />
      <div
        className="absolute top-0 start-0 h-full rounded-full"
        style={{ width: `${pct}%`, background: accent ?? "currentColor", transition: `width ${transition}` }}
      />
      <span
        className="absolute top-1/2 size-[7px] -translate-y-1/2 rounded-full"
        style={{
          insetInlineStart: `calc(${pct}% - 3.5px)`,
          background: accent ?? "currentColor",
          transition: `inset-inline-start ${transition}`,
        }}
      />
    </div>
  );
}
