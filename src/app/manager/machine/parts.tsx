import type { ReactNode } from "react";
import { cn } from "@/app/manager/ui";
import { KEEP } from "./useMachine";
import type { Group } from "./facts";

/** The last minute, newest at the right; `max` fixes the top, or the highest value is. */
export function Trend({ values, also, max, height = 34 }: {
  values: number[];
  /** a second, fainter line on the same scale */
  also?: number[];
  max?: number;
  height?: number;
}) {
  const top = max ?? Math.max(1, ...values, ...(also ?? []));
  const x = (i: number, n: number) => ((KEEP - n + i) / (KEEP - 1)) * 100;
  const y = (v: number) => 1 + (1 - Math.min(1, v / top)) * (height - 2);
  const line = (list: number[]) => list.map((v, i) => `${x(i, list.length).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  return (
    <svg
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      width="100%"
      height={height}
      className="block"
      aria-hidden
      // time runs the same way in every language
      style={{ direction: "ltr" }}
    >
      {values.length > 1 && (
        <>
          <polygon
            points={`${x(0, values.length)},${height} ${line(values)} 100,${height}`}
            fill="var(--accent-fill)"
            opacity={0.16}
          />
          <polyline
            points={line(values)}
            fill="none"
            stroke="var(--accent-fill)"
            strokeWidth={1.5}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </>
      )}
      {also && also.length > 1 && (
        <polyline
          points={line(also)}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.25}
          strokeLinejoin="round"
          opacity={0.45}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

export function Meter({ value, label }: { value: number; label: string }) {
  const v = Math.min(100, Math.max(0, value));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-1 overflow-hidden rounded-full bg-white/10"
    >
      <div
        className={cn("h-full rounded-full", v >= 95 ? "bg-[#e0675d]" : "bg-accent")}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}

export function Tile({ icon, title, value, sub, children, onClick }: {
  icon?: ReactNode;
  title: string;
  value: string;
  sub?: ReactNode;
  children?: ReactNode;
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[11px] text-ink-400">
        {icon}
        <span className="truncate">{title}</span>
      </span>
      <span className="mt-1 block text-[18px] leading-tight font-semibold text-ink-100 tabular-nums">{value}</span>
      {sub && <span className="mt-0.5 block truncate text-[11px] text-ink-500 tabular-nums">{sub}</span>}
      {children && <span className="mt-2 block text-ink-300">{children}</span>}
    </>
  );
  return onClick ? (
    <button type="button" className="card block min-w-0 p-3 text-start transition-colors hover:bg-ink-800" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="card min-w-0 p-3">{body}</div>
  );
}

export function Facts({ group }: { group: Group }) {
  return (
    <section className="mb-4">
      <h2 className="mb-1.5 px-0.5 text-[11.5px] font-semibold text-ink-400">
        <bdi>{group.title}</bdi>
      </h2>
      <dl className="card divide-y divide-white/5">
        {group.facts.map((f) => (
          <div key={f.label} className="flex gap-4 px-3.5 py-2 text-[12px]">
            <dt className="w-36 shrink-0 text-ink-400">{f.label}</dt>
            <dd className="min-w-0 flex-1 break-words whitespace-pre-line text-ink-100 select-text">
              <bdi>{f.value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
