import { useId, type ReactNode } from "react";
import { cn } from "./cn";

/**
 * A choice you make by looking at it: each option is a small picture of what
 * it does, with its name underneath. Real radio inputs, so the arrow keys move
 * through them and the group is announced as one.
 */
export function Choices<T extends string>({
  value,
  onChange,
  options,
  label,
  disabled,
  ltr,
  min = 0,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; label: string; preview: ReactNode; text?: string }[];
  label: string;
  disabled?: boolean;
  /** options that stand for places on the physical screen keep one order in every language */
  ltr?: boolean;
  /** narrowest an option may get before the row wraps; 0 keeps them on one line */
  min?: number;
}) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      dir={ltr ? "ltr" : undefined}
      className="grid gap-2"
      style={{
        gridTemplateColumns: min
          ? `repeat(auto-fill, minmax(${min}px, 1fr))`
          : `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <label
            key={o.value}
            className={cn(
              "group relative block min-w-0 rounded-[14px] has-focus-visible:outline-2",
              "has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-text",
              disabled && "pointer-events-none opacity-40",
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              checked={on}
              disabled={disabled}
              onChange={() => onChange(o.value)}
            />
            <span
              className={cn(
                "block rounded-[14px] p-1 ring-inset transition-[box-shadow,transform] duration-200 ease-spring",
                on ? "ring-2 ring-accent" : "ring-1 ring-transparent group-hover:ring-white/20 group-active:scale-[0.97]",
              )}
            >
              {o.preview}
            </span>
            <span
              dir="auto"
              className={cn(
                "mt-1 block truncate px-0.5 text-center text-[11.5px] first-letter:uppercase",
                on ? "font-medium text-accent-text" : "text-ink-400 group-hover:text-ink-200",
              )}
            >
              {o.label}
            </span>
            {o.text && <span className="mt-0.5 block text-center text-[11px] leading-snug text-ink-500">{o.text}</span>}
          </label>
        );
      })}
    </div>
  );
}
