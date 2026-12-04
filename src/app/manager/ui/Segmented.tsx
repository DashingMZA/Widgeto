import { useId, type ReactNode } from "react";
import { motion } from "motion/react";
import { cn } from "./cn";

/** the island's tab strip spring, for the pill that follows the choice */
const SLIDE = { type: "spring", stiffness: 560, damping: 40, mass: 0.7 } as const;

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
  // one thumb per control, so two of them on a page never trade it
  const thumb = useId();
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "items-center gap-0.5 rounded-full bg-white/6 p-0.75 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]",
        fill ? "flex" : "inline-flex",
      )}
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
              "relative flex h-6.5 items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-medium",
              "whitespace-nowrap transition-colors duration-150",
              fill && "flex-1 px-1",
              active ? "text-white" : "text-ink-400 hover:text-ink-100",
            )}
          >
            {active && (
              <motion.span
                layoutId={thumb}
                transition={SLIDE}
                aria-hidden
                className="absolute inset-0 rounded-full bg-white/13 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]"
              />
            )}
            <span className="relative flex items-center gap-1.5">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
