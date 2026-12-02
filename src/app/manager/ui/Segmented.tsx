import type { ReactNode } from "react";
import { cn } from "./cn";

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  fill = false,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; label: ReactNode; title?: string }[];
  /** stretch across the space it is given, every segment the same width */
  fill?: boolean;
  label?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("items-center gap-0.5 rounded-md bg-black/25 p-0.5", fill ? "flex" : "inline-flex")}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            title={o.title}
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex h-6.5 items-center justify-center gap-1.5 rounded-[5px] px-2.5 text-[12px] font-medium",
              "whitespace-nowrap transition-colors duration-150",
              fill && "flex-1 px-1",
              active ? "bg-(--accent-soft) text-accent-text" : "text-ink-400 hover:bg-white/5 hover:text-ink-200",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
