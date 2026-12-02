import type { ReactNode } from "react";

/** Row scaffolding shared by every panel. */
export function Field({
  label,
  hint,
  children,
  stack,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  stack?: boolean;
}) {
  return (
    <div
      className={
        stack
          ? "flex flex-col gap-2 py-2.5"
          : "flex items-center justify-between gap-4 py-2.5"
      }
    >
      <div className="min-w-0">
        <div className="text-[12.5px] text-ink-100">{label}</div>
        {hint && <div className="mt-0.5 text-[11px] leading-[1.4] text-ink-500">{hint}</div>}
      </div>
      <div className={stack ? "" : "shrink-0"}>{children}</div>
    </div>
  );
}
