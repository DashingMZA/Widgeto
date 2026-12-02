import type { ReactNode } from "react";
import type { IslandAlign, IslandStyle } from "@/shared/types/settings";
import { IslandMock } from "./IslandMock";

/** A slice of the top of a screen with the island on it, for option cards. */
export function IslandThumb({
  shape,
  align = "center",
  scale = 0.6,
  height = 56,
  top = 7,
  children,
}: {
  shape: IslandStyle;
  align?: IslandAlign;
  scale?: number;
  height?: number;
  top?: number;
  children?: ReactNode;
}) {
  return (
    <span className="stage block" style={{ height }}>
      <IslandMock
        shape={shape}
        scale={scale}
        className={align === "center" ? "-translate-x-1/2" : undefined}
        style={{
          top: shape === "notch" ? 0 : top,
          left: align === "left" ? 12 : align === "center" ? "50%" : undefined,
          right: align === "right" ? 12 : undefined,
        }}
      >
        {children}
      </IslandMock>
    </span>
  );
}
