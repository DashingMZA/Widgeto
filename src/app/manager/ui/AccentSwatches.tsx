import type { ReactNode } from "react";
import { cn } from "./cn";
import { ACCENTS } from "./accents";
import { useT } from "@/app/manager/i18n";

/** The colour everything in the window that is on, chosen or next is drawn in. */
export function AccentSwatches({
  value,
  onChange,
  colours = ACCENTS,
  children,
}: {
  value: string;
  onChange: (c: string) => void;
  colours?: readonly string[];
  /** anything that belongs on the same line, like a custom colour */
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={t("Accent colour")}>
      {colours.map((c) => {
        const on = value.toLowerCase() === c.toLowerCase();
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={c}
            onClick={() => onChange(c)}
            className={cn(
              "size-4.5 rounded-full transition-shadow",
              on
                ? "shadow-[0_0_0_2px_var(--color-ink-850),0_0_0_3.5px_var(--color-ink-100)]"
                : "hover:shadow-[0_0_0_2px_var(--color-ink-850),0_0_0_3.5px_rgba(255,255,255,0.3)]",
            )}
            style={{ background: c }}
          />
        );
      })}
      {children}
    </div>
  );
}
