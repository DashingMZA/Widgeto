import type { CSSProperties, ReactNode } from "react";
import type { IslandStyle } from "@/shared/types/settings";

/** How far the notch's top corners flare, as the island itself works it out. */
const earOf = (r: number, ratio: number) => Math.round(Math.min(32, Math.max(4, r * ratio)));

/**
 * The island's outline — pill or notch — with its corners, flare and opacity
 * drawn by the same rules as the real one. Sized in island units and scaled as
 * a whole, so what is inside keeps its proportions.
 */
export function IslandMock({
  shape,
  w = 176,
  h = 34,
  r = 17,
  scale = 1,
  roundness = 1,
  opacity = 1,
  earSize = 0.5,
  className,
  style,
  children,
}: {
  shape: IslandStyle;
  w?: number;
  h?: number;
  r?: number;
  scale?: number;
  roundness?: number;
  opacity?: number;
  earSize?: number;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  const notch = shape === "notch";
  const radius = Math.round(r * roundness) * scale;
  const ear = earOf(r, earSize) * scale;
  const bg = `rgba(0, 0, 0, ${opacity})`;
  return (
    <span
      dir="ltr"
      className={`absolute block ${className ?? ""}`}
      style={{ width: w * scale, height: h * scale, ...style }}
    >
      <span
        className="absolute inset-0 overflow-hidden transition-[border-radius] duration-200"
        style={{
          background: bg,
          borderRadius: notch ? `0 0 ${radius}px ${radius}px` : radius,
          boxShadow: notch
            ? "inset 0 -1px 0 rgba(255,255,255,0.08)"
            : "inset 0 0 0 1px rgba(255,255,255,0.07), 0 6px 16px -6px rgba(0,0,0,0.5)",
        }}
      >
        {children && (
          <span className="absolute top-0 left-0 block origin-top-left" style={{ width: w, height: h, scale: `${scale}` }}>
            {children}
          </span>
        )}
      </span>
      {notch && (
        <>
          <span
            className="absolute top-0"
            style={{
              right: "100%",
              marginRight: -0.5,
              width: ear,
              height: ear,
              background: `radial-gradient(100% 100% at 0 100%, transparent calc(100% - 0.75px), ${bg} calc(100% + 0.25px))`,
            }}
          />
          <span
            className="absolute top-0"
            style={{
              left: "100%",
              marginLeft: -0.5,
              width: ear,
              height: ear,
              background: `radial-gradient(100% 100% at 100% 100%, transparent calc(100% - 0.75px), ${bg} calc(100% + 0.25px))`,
            }}
          />
        </>
      )}
    </span>
  );
}
