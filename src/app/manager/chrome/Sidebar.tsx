import { motion } from "motion/react";
import { useApp } from "@/app/manager/store";
import { cn } from "@/app/manager/ui";
import { PageIcon } from "@/app/manager/settings/PageIcon";
import { TABS, type TabId } from "@/app/manager/settings/tabs";
import { useBuild } from "@/app/manager/about/useBuild";
import { digits, useT } from "@/app/manager/i18n";

/** A rule between what is on the desktop, how it looks, and the app itself. */
const BREAK_AFTER = new Set<TabId>(["desktop", "layout", "shortcuts"]);

/** the island's own spring, for the pill that follows the open page */
const SLIDE = { type: "spring", stiffness: 520, damping: 40, mass: 0.8 } as const;

export default function Sidebar({ tab, onTab }: { tab: TabId; onTab: (id: TabId) => void }) {
  const t = useT();
  const live = useApp((s) => s.widgets.filter((w) => w.open).length);
  const build = useBuild();

  return (
    <nav className="flex w-44 shrink-0 flex-col px-2.5 pt-1 pb-3" aria-label={t("Pages")}>
      {TABS.map(({ id, label }) => {
        const active = tab === id;
        return (
          <div key={id}>
            <button
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => onTab(id)}
              className={cn(
                "group relative flex h-9 w-full items-center gap-2.5 rounded-full ps-1.5 pe-2 text-start text-[12.5px]",
                "transition-colors duration-150",
                active ? "font-medium text-white" : "text-ink-300 hover:bg-white/5 hover:text-ink-100",
              )}
            >
              {active && (
                <motion.span
                  layoutId="sidebar-thumb"
                  transition={SLIDE}
                  aria-hidden
                  className="absolute inset-0 rounded-full bg-white/10 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
                />
              )}
              <span className="relative">
                <PageIcon id={id} vivid={active} />
              </span>
              <span className="relative min-w-0 flex-1 truncate">{t(label)}</span>
              {id === "desktop" && (
                <span
                  className={cn(
                    "relative grid h-4.5 min-w-4.5 place-items-center rounded-full px-1.5 text-[10.5px] font-semibold tabular-nums",
                    active ? "bg-white text-black" : "bg-white/8 text-ink-400",
                  )}
                >
                  {digits(live)}
                </span>
              )}
            </button>
            {BREAK_AFTER.has(id) && <div className="mx-3 my-2 h-px bg-white/6" />}
          </div>
        );
      })}
      <div className="flex-1" />
      {build.version !== "—" && (
        <div dir="ltr" className="flex px-1.5 rtl:justify-end">
          <span className="chip bg-white/5 text-ink-500">v{build.version}</span>
        </div>
      )}
    </nav>
  );
}
