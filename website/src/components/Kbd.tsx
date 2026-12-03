import type { ReactNode } from "react";
import clsx from "clsx";

export function Kbd({ children, small }: { children: ReactNode; small?: boolean }) {
  return (
    <kbd
      className={clsx(
        "inline-flex items-center justify-center rounded-lg bg-white/[0.07] font-sans font-semibold text-ink-100 shadow-[inset_0_-2px_0_rgba(0,0,0,0.4),inset_0_0_0_1px_rgba(255,255,255,0.1)]",
        small ? "h-6 min-w-6 px-1.5 text-[11.5px]" : "h-8 min-w-8 px-2.5 text-[13px]",
      )}
    >
      {children}
    </kbd>
  );
}

/** A key combination, as keycaps. */
export function Keys({ keys, small }: { keys: string[]; small?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((k) => (
        <Kbd key={k} small={small}>
          {k}
        </Kbd>
      ))}
    </span>
  );
}
