import { useApp } from "@/app/manager/store";
import { cn } from "@/app/manager/ui";
import { PageIcon } from "@/app/manager/settings/PageIcon";
import { TABS, type TabId } from "@/app/manager/settings/tabs";
import { useBuild } from "@/app/manager/about/useBuild";
import { digits, useT } from "@/app/manager/i18n";

/** A rule between what is on the desktop, how it looks, and the app itself. */
const BREAK_AFTER = new Set<TabId>(["desktop", "layout", "shortcuts"]);

export default function Sidebar({ tab, onTab }: { tab: TabId; onTab: (id: TabId) => void }) {
  const t = useT();
  const live = useApp((s) => s.widgets.filter((w) => w.open).length);
  const build = useBuild();

  return (
    <nav className="flex w-41 shrink-0 flex-col px-2 pt-1 pb-2.5" aria-label={t("Pages")}>
      {TABS.map(({ id, label }) => {
        const active = tab === id;
        return (
          <div key={id}>
            <button
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => onTab(id)}
              className={cn(
                "group flex h-9 w-full items-center gap-2.5 rounded-lg px-1.5 text-start text-[12.5px] transition-colors",
                active ? "bg-white/9 font-medium text-white" : "text-ink-300 hover:bg-white/5 hover:text-ink-100",
              )}
            >
              <PageIcon id={id} vivid={active} />
              <span className="min-w-0 flex-1 truncate">{t(label)}</span>
              {id === "desktop" && (
                <span className="pe-1 text-[11px] text-ink-500 tabular-nums">{digits(live)}</span>
              )}
            </button>
            {BREAK_AFTER.has(id) && <div className="mx-2 my-1.5 h-px bg-white/7" />}
          </div>
        );
      })}
      <div className="flex-1" />
      <div dir="ltr" className="px-2.5 text-start text-[11px] text-ink-500 rtl:text-end">
        {build.version === "—" ? "" : `v${build.version}`}
      </div>
    </nav>
  );
}
