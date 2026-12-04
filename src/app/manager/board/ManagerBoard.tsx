import { useMemo, useState } from "react";
import { ArrowDownUp, Eye, EyeOff, Lock, LockOpen, Magnet, Search } from "lucide-react";
import { ProfileBar } from "@/app/manager/profiles/ProfileBar";
import { DesktopMap } from "@/app/manager/preview/DesktopMap";
import { useApp } from "@/app/manager/store";
import { Segmented } from "@/app/manager/ui";
import { WIDGETS } from "@/app/manager/widgets/catalogue";
import type { WidgetKind } from "@/shared/types/widget";
import { useT } from "@/app/manager/i18n";
import { WidgetCard } from "./WidgetCard";

type Filter = "all" | "active";

/**
 * Home. The desktop as it is right now, what can be done to all of it, and
 * every widget there is. Placement happens by dragging the widget itself.
 */
export default function ManagerBoard({ onOpen }: { onOpen: (kind: WidgetKind) => void }) {
  const t = useT();
  const widgets = useApp((s) => s.widgets);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const state = useMemo(() => new Map(widgets.map((w) => [w.kind, w])), [widgets]);
  const live = widgets.filter((w) => w.open).length;

  const q = query.trim().toLowerCase();
  const rows = WIDGETS.filter((d) =>
    q
      ? // names are matched in English and in the UI language, whichever was typed
        [d.name, d.description, d.nameEn, d.descriptionEn].some((s) => s.toLowerCase().includes(q))
      : filter === "all" || state.get(d.kind)?.open,
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-160 px-6 pt-6 pb-6">
        {/* the desktop as it is, in one of the island's cards */}
        <section className="card grid grid-cols-[264px_minmax(0,1fr)] items-center gap-5 p-3 pe-4">
          <DesktopMap width={264} onPick={onOpen} />
          <div className="min-w-0">
            <h1 className="heading text-[21px] leading-[1.15]">
              {t("{live} of {total} on your desktop", { live, total: WIDGETS.length })}
            </h1>
            <p className="mt-1.5 text-[11.5px] leading-[1.45] text-ink-500">
              {t("Drag a widget on screen to move it. It snaps to corners, edges and its neighbours.")}
            </p>
            <Actions live={live} />
          </div>
        </section>

        <div className="mt-6">
          <ProfileBar />
        </div>

        <div className="mt-6 mb-2.5 flex items-center gap-2">
          <h2 className="flex-1 px-1 text-[12.5px] font-semibold text-ink-200">{t("Widgets")}</h2>
          <label className="field flex w-40 items-center gap-2">
            <Search size={13} className="shrink-0 text-ink-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Search")}
              className="min-w-0 flex-1 bg-transparent outline-none"
            />
          </label>
          <Segmented<Filter>
            label={t("Show")}
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: t("All") },
              { value: "active", label: t("On desktop") },
            ]}
          />
        </div>

        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))" }}>
          {rows.map((def) => {
            const w = state.get(def.kind);
            return w ? <WidgetCard key={def.kind} def={def} widget={w} onOpen={onOpen} /> : null;
          })}
        </div>

        {rows.length === 0 && (
          <div className="py-12 text-center">
            <div className="text-[12.5px] text-ink-400">
              {q ? t("No widget matches “{q}”", { q: query }) : t("Nothing on the desktop yet")}
            </div>
            {!q && (
              <button className="btn btn-primary mx-auto mt-3" onClick={() => setFilter("all")}>
                {t("Browse all widgets")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** What can be done to every widget at once. */
function Actions({ live }: { live: number }) {
  const t = useT();
  const lockAll = useApp((s) => s.settings.lockAll);
  const update = useApp((s) => s.update);
  const autoArrangeNow = useApp((s) => s.autoArrangeNow);
  const redock = useApp((s) => s.redock);
  const openAll = useApp((s) => s.openAll);
  const closeAll = useApp((s) => s.closeAll);
  const all = live === WIDGETS.length;

  return (
    <div className="mt-3.5 grid grid-cols-2 gap-1.5">
      {/* nothing may move while everything is locked */}
      <button className="btn" disabled={lockAll} onClick={() => autoArrangeNow()}>
        <ArrowDownUp size={13} className="text-accent-text" /> {t("Arrange")}
      </button>
      <button className="btn" disabled={lockAll} onClick={redock}>
        <Magnet size={13} className="text-accent-text" /> {t("Dock")}
      </button>
      <button
        className="btn"
        data-selected={lockAll}
        aria-pressed={lockAll}
        onClick={() => update({ lockAll: !lockAll })}
      >
        {lockAll ? <Lock size={13} /> : <LockOpen size={13} className="text-accent-text" />}
        {lockAll ? t("Locked") : t("Lock")}
      </button>
      <button className="btn" onClick={() => (all ? closeAll() : openAll())}>
        {all ? <EyeOff size={13} className="text-accent-text" /> : <Eye size={13} className="text-accent-text" />} {all ? t("Hide all") : t("Show all")}
      </button>
    </div>
  );
}
