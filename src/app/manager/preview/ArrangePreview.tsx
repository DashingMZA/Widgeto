import { arrange } from "@/app/manager/desktop/arrange";
import type { ArrangeMode } from "@/shared/types/geometry";

/** A stand-in screen. Small enough that a tile still reads as a tile. */
const SCREEN = { w: 1280, h: 720 };
const TILE = 176;
const ITEMS = Array.from({ length: 7 }, (_, i) => ({ id: String(i), w: TILE, h: TILE }));
const LIGHT = new Set([0, 3, 4]);

/**
 * The real arranger run on a stand-in screen, so the thumbnail can never
 * promise a layout the desktop does not get. Optionally shows the snapping
 * grid and how far from each edge the docks reach.
 */
export function ArrangePreview({
  mode,
  gap,
  margin,
  grid,
  dock,
  className,
}: {
  mode: ArrangeMode;
  gap: number;
  margin: number;
  /** px between grid dots, when snapping to the grid */
  grid?: number;
  /** how close to the margin a widget is captured, when docking */
  dock?: number;
  className?: string;
}) {
  const pos = arrange(ITEMS, SCREEN, mode, gap, margin);
  // the dots are drawn every few steps: at this scale each one would be a haze
  const step = grid ? grid * Math.max(1, Math.round(32 / grid)) : 0;
  return (
    <span className={`stage block ${className ?? ""}`}>
      <svg viewBox={`0 0 ${SCREEN.w} ${SCREEN.h}`} className="relative block w-full" aria-hidden>
        {step > 0 && (
          <>
            <defs>
              <pattern id="snap-grid" width={step} height={step} patternUnits="userSpaceOnUse">
                <circle cx={step / 2} cy={step / 2} r="2" fill="#fff" opacity="0.22" />
              </pattern>
            </defs>
            <rect width={SCREEN.w} height={SCREEN.h} fill="url(#snap-grid)" />
          </>
        )}
        {dock !== undefined && (
          <rect
            x={(margin + dock) / 2}
            y={(margin + dock) / 2}
            width={SCREEN.w - margin - dock}
            height={SCREEN.h - margin - dock}
            rx="10"
            fill="none"
            stroke="#fff"
            strokeOpacity="0.07"
            strokeWidth={margin + dock}
          />
        )}
        {dock !== undefined && (
          <rect
            x={margin}
            y={margin}
            width={SCREEN.w - margin * 2}
            height={SCREEN.h - margin * 2}
            rx="10"
            fill="none"
            stroke="#fff"
            strokeOpacity="0.5"
            strokeWidth="2.5"
            strokeDasharray="10 9"
          />
        )}
        {ITEMS.map((it, i) => (
          <rect
            key={it.id}
            width={TILE}
            height={TILE}
            rx="30"
            fill={LIGHT.has(i) ? "#fbfbfa" : "#0a0a0b"}
            stroke="#fff"
            strokeOpacity={mode === "cascade" ? 0.22 : 0}
            strokeWidth="3"
            style={{
              transform: `translate(${pos[it.id].x}px, ${pos[it.id].y}px)`,
              transition: "transform 260ms var(--ease-out-expo)",
            }}
          />
        ))}
      </svg>
    </span>
  );
}
