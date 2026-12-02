import { forwardRef, type ReactNode } from "react";
import { useApp } from "@/app/manager/store";
import { WidgetTile } from "@/app/manager/preview/WidgetTile";
import type { WidgetKind } from "@/shared/types/widget";
import { tileAccent } from "@/shared/widgets/kinds";

/** The title block every step opens with. The heading takes focus on arrival. */
export const StepHeader = forwardRef<HTMLHeadingElement, { title: string; children?: ReactNode }>(
  function StepHeader({ title, children }, ref) {
    return (
      <div className="mb-5">
        <h2 ref={ref} tabIndex={-1} className="heading text-[20px] leading-tight outline-none">
          {title}
        </h2>
        {children && (
          <p className="mt-1 max-w-120 text-[12.5px] leading-relaxed text-ink-400">{children}</p>
        )}
      </div>
    );
  },
);

/** A widget's miniature, in the accent being picked right now. */
export function Tile({
  kind,
  size,
  clock24h,
  unit,
  className,
}: {
  kind: WidgetKind;
  size: number;
  clock24h?: boolean;
  unit?: "C" | "F";
  className?: string;
}) {
  const accent = useApp((s) => s.settings.accent);
  const radius = useApp((s) => s.settings.radius);
  return (
    <WidgetTile
      kind={kind}
      size={size}
      accent={tileAccent(kind, undefined, accent)}
      radius={radius}
      clock24h={clock24h}
      unit={unit}
      className={className}
    />
  );
}
