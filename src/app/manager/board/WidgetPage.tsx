import { ArrowLeft, Lock, LockOpen } from "lucide-react";
import { useApp } from "@/app/manager/store";
import { Segmented, Toggle } from "@/app/manager/ui";
import { WidgetTile } from "@/app/manager/preview/WidgetTile";
import WidgetSettingsPanel from "@/app/manager/settings/widget/WidgetSettingsPanel";
import { byKind } from "@/app/manager/widgets/catalogue";
import type { SizeKey, WidgetKind } from "@/shared/types/widget";
import { sizeOf, tileAccent } from "@/shared/widgets/kinds";
import { digits, useT } from "@/app/manager/i18n";

const SIZES = [
  { value: "sm", label: "S", title: "Small size" },
  { value: "md", label: "M", title: "Medium size" },
  { value: "lg", label: "L", title: "Large size" },
] as const satisfies readonly { value: SizeKey; label: string; title: string }[];

const DOCK = {
  "top-left": "top left", top: "top", "top-right": "top right", left: "left", center: "centre",
  right: "right", "bottom-left": "bottom left", bottom: "bottom", "bottom-right": "bottom right",
} as const;

/** One widget: how it looks, at the size it is set to, beside everything it can be told. */
export default function WidgetPage({ kind, onBack }: { kind: WidgetKind; onBack: () => void }) {
  const t = useT();
  const def = byKind(kind);
  const w = useApp((s) => s.widgets.find((x) => x.kind === kind)!);
  const s = useApp((st) => st.settings);
  const areas = useApp((st) => st.areas);
  const setOpen = useApp((st) => st.setOpen);
  const setSize = useApp((st) => st.setSize);
  const setDisplay = useApp((st) => st.setDisplay);
  const toggleLock = useApp((st) => st.toggleLock);
  const locked = w.locked || s.lockAll;

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center gap-2.5 px-6 pt-4 pb-3.5">
        <button
          className="btn btn-ghost -ms-2 size-7 px-0"
          onClick={onBack}
          title={t("Back to the desktop page")}
          aria-label={t("Back to the desktop page")}
        >
          <ArrowLeft size={15} className="rtl:-scale-x-100" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="heading text-[17px] leading-tight">{def.name}</h1>
          <p className="truncate text-[12px] text-ink-500">{def.description}</p>
        </div>
        <label className="flex items-center gap-2.5 text-[12px] text-ink-300">
          {t("On desktop")}
          <Toggle checked={w.open} onChange={(v) => setOpen(kind, v)} label={t("On desktop")} />
        </label>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[184px_minmax(0,1fr)] gap-5 px-6">
        {/* ------------------------------------------------------ as it looks */}
        <div className="min-w-0">
          <div className="stage grid h-46 place-items-center">
            <div className="transition-[width,height] duration-200" style={{ width: sizeOf(kind, w.size)[0] * 0.58 }}>
              <WidgetTile
                kind={kind}
                size={sizeOf(kind, w.size)[0] * 0.58}
                accent={tileAccent(kind, w.accent, s.accent)}
                theme={w.theme}
                radius={s.radius}
                alpha={s.widgetAlpha}
                blur={s.blur && !s.lowMemory}
                config={w.config}
                clock24h={s.clock24h}
                unit={s.temperatureUnit}
              />
            </div>
          </div>

          <div className="mt-2.5 space-y-2">
            <Segmented<SizeKey>
              fill
              label={t("Size")}
              value={w.size}
              onChange={(v) => setSize(kind, v)}
              options={SIZES.map((x) => ({ value: x.value, label: t(x.label), title: t(x.title) }))}
            />
            {areas.length > 1 && (
              <Segmented<string>
                fill
                label={t("Display")}
                value={String(w.display)}
                onChange={(v) => setDisplay(kind, Number(v))}
                options={areas.map((a, i) => ({
                  value: String(i),
                  label: t("Display {n}", { n: i + 1 }),
                  title: a.name ? t("Move to {name}", { name: a.name }) : undefined,
                }))}
              />
            )}
            <button
              className="btn w-full"
              data-selected={locked}
              aria-pressed={locked}
              onClick={() => toggleLock(kind)}
            >
              {locked ? <Lock size={12} /> : <LockOpen size={12} />}
              {locked ? t("Position locked") : t("Lock position")}
            </button>
            {w.open && (
              <p className="px-0.5 text-center text-[11px] text-ink-500 tabular-nums">
                <bdi>
                  {digits(Math.round(w.x))}, {digits(Math.round(w.y))}
                </bdi>
                {w.dock ? ` · ${t(DOCK[w.dock])}` : ""}
              </p>
            )}
          </div>
        </div>

        {/* ------------------------------------------------- what it can be told */}
        <div className="-me-3 min-h-0 overflow-y-auto pe-3 pb-5">
          <WidgetSettingsPanel kind={kind} />
        </div>
      </div>
    </div>
  );
}
