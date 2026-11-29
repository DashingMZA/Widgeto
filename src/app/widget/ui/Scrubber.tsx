import { useRef, useState } from "react";
import { cx } from "@/shared/lib/cx";

/**
 * A seek bar: click anywhere to jump, drag to scrub, arrow keys to nudge.
 * The track thickens and the knob grows under the pointer; `onScrub` fires
 * while dragging (to preview the time), `onSeek` once on release.
 *
 * The fill follows `value` exactly, with no easing: whoever drives it ticks
 * often enough that each step is about a pixel, so the bar reads as moving
 * smoothly without ever trailing where the track really is.
 */
export function Scrubber({
  value,
  onScrub,
  onSeek,
  colour = "currentColor",
  disabled,
  label,
}: {
  /** 0 – 1 */
  value: number;
  onScrub?: (v: number | null) => void;
  onSeek?: (v: number) => void;
  colour?: string;
  disabled?: boolean;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  // read by the pointer handlers, which can fire again before a re-render
  const dragging = useRef(false);
  const shown = Math.min(1, Math.max(0, drag ?? value));


  const at = (x: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || r.width === 0) return 0;
    return Math.min(1, Math.max(0, (x - r.left) / r.width));
  };
  const move = (v: number | null) => {
    dragging.current = v !== null;
    setDrag(v);
    onScrub?.(v);
  };

  return (
    <div
      ref={ref}
      data-nodrag
      role="slider"
      // a timeline reads left to right in every language
      dir="ltr"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      className={cx("scrubber", drag !== null && "is-drag", disabled && "is-off")}
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        move(at(e.clientX));
      }}
      onPointerMove={(e) => {
        if (!dragging.current) return;
        move(at(e.clientX));
      }}
      onPointerUp={(e) => {
        if (!dragging.current) return;
        const v = at(e.clientX);
        move(null);
        onSeek?.(v);
      }}
      onPointerCancel={() => move(null)}
      onKeyDown={(e) => {
        if (disabled) return;
        const step = e.key === "ArrowRight" ? 0.03 : e.key === "ArrowLeft" ? -0.03 : 0;
        if (!step) return;
        e.preventDefault();
        onSeek?.(Math.min(1, Math.max(0, value + step)));
      }}
    >
      <div className="scrubber-track">
        <div className="scrubber-rail" />
        <div
          className="scrubber-fill"
          style={{ width: `${shown * 100}%`, background: colour }}
        />
      </div>
      <span
        className="scrubber-knob"
        style={{ left: `${shown * 100}%`, background: colour }}
      />
    </div>
  );
}
