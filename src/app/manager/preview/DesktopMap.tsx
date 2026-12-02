import { useApp } from "@/app/manager/store";
import { byKind } from "@/app/manager/widgets/catalogue";
import { useT } from "@/app/manager/i18n";
import { sizeOf, tileAccent } from "@/shared/widgets/kinds";
import type { WidgetKind } from "@/shared/types/widget";
import { IslandMock } from "./IslandMock";
import { WidgetTile } from "./WidgetTile";

/**
 * Every monitor, to scale, with the widgets where they actually are. It is a
 * picture of the desktop rather than a canvas — widgets are still moved by
 * dragging them on screen — but clicking one opens its settings.
 */
export function DesktopMap({ width, onPick }: { width: number; onPick: (kind: WidgetKind) => void }) {
  const t = useT();
  const areas = useApp((s) => s.areas);
  const widgets = useApp((s) => s.widgets);
  const s = useApp((st) => st.settings);

  const GAP = 6;
  const total = areas.reduce((n, a) => n + a.w, 0) || 1920;
  const tallest = Math.max(...areas.map((a) => a.h), 1);
  const k = Math.min((width - GAP * (areas.length - 1)) / total, 150 / tallest);
  const islandOn = Math.max(0, s.islandMonitor ? areas.findIndex((a) => a.name === s.islandMonitor) : 0);

  return (
    // a picture of the physical screen: never mirrored
    <div dir="ltr" className="flex items-center justify-center" style={{ gap: GAP, width }}>
      {areas.map((a, i) => (
        <div key={i} className="stage isolate shrink-0" style={{ width: a.w * k, height: a.h * k }}>
          {s.island && islandOn === i && (
            <IslandMock
              shape={s.islandStyle}
              w={176}
              h={34}
              scale={k * 1.15}
              className={s.islandAlign === "center" ? "-translate-x-1/2" : undefined}
              style={{
                // always on top, as it is on screen; the page's own sticky parts sit above this
                zIndex: 10_000,
                top: s.islandStyle === "notch" ? 0 : Math.max(1.5, s.islandTop * k),
                left: s.islandAlign === "left" ? 5 : s.islandAlign === "center" ? "50%" : undefined,
                right: s.islandAlign === "right" ? 5 : undefined,
              }}
            />
          )}
          {widgets
            .filter((w) => w.open && (areas[w.display] ? w.display : 0) === i)
            .map((w) => {
              const [px] = sizeOf(w.kind, w.size);
              const name = byKind(w.kind).name;
              return (
                <button
                  key={w.kind}
                  type="button"
                  title={name}
                  aria-label={t("{name} settings", { name })}
                  onClick={() => onPick(w.kind)}
                  className="absolute transition-[left,top] duration-200 ease-out-expo hover:brightness-125"
                  style={{ left: w.x * k, top: w.y * k, zIndex: w.z }}
                >
                  <WidgetTile
                    kind={w.kind}
                    size={px * k}
                    accent={tileAccent(w.kind, w.accent, s.accent)}
                    theme={w.theme}
                    radius={s.radius}
                    alpha={s.widgetAlpha}
                    config={w.config}
                    clock24h={s.clock24h}
                    unit={s.temperatureUnit}
                  />
                </button>
              );
            })}
        </div>
      ))}
    </div>
  );
}
