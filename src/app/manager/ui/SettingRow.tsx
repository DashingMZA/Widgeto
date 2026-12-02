import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * One labelled control inside a settings group. Named `SettingRow` rather
 * than `Row` because the widget layer exports a `ListRow` of its own and the
 * two are nothing alike — the old shared name made a wrong import invisible.
 */
export function SettingRow({
  title,
  hint,
  children,
  stack = false,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  /** put a wide control under its label instead of beside it */
  stack?: boolean;
}) {
  return (
    <div className={cn("flex gap-x-5 gap-y-2 px-3.5 py-2.5", stack ? "flex-col" : "items-center justify-between")}>
      <div className="min-w-0">
        <div className="text-[12.5px] text-ink-100">{title}</div>
        {hint && <div className="mt-0.5 text-[11px] leading-[1.45] text-ink-500">{hint}</div>}
      </div>
      <div className={stack ? "min-w-0" : "flex shrink-0 items-center"}>{children}</div>
    </div>
  );
}

/** The width every slider on the settings pages shares. */
export const Slot = ({ children }: { children: ReactNode }) => <div className="w-44">{children}</div>;

export function SettingGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      <h2 className="mb-1.5 px-0.5 text-[11.5px] font-semibold text-ink-400">{title}</h2>
      <div className="card divide-y divide-white/5">{children}</div>
    </section>
  );
}
