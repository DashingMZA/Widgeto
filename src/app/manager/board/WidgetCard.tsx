import { memo } from "react";
import { Check, Lock, Plus } from "lucide-react";
import { cn } from "@/app/manager/ui";
import { useApp } from "@/app/manager/store";
import { WidgetTile } from "@/app/manager/preview/WidgetTile";
import type { WidgetDef } from "@/app/manager/widgets/catalogue";
import type { WidgetInstance, WidgetKind } from "@/shared/types/widget";
import { tileAccent } from "@/shared/widgets/kinds";
import { useT } from "@/app/manager/i18n";

/**
 * One widget in the gallery: its tile, its name, and a corner button that puts
 * it on the desktop or takes it off. The rest of the card opens its settings.
 *
 * Memoised, and subscribed to single settings rather than the whole object, so
 * tinting one widget re-renders one card.
 */
export const WidgetCard = memo(function WidgetCard({
  def,
  widget,
  onOpen,
}: {
  def: WidgetDef;
  widget: WidgetInstance;
  onOpen: (kind: WidgetKind) => void;
}) {
  const t = useT();
  const accent = useApp((s) => s.settings.accent);
  const radius = useApp((s) => s.settings.radius);
  const clock24h = useApp((s) => s.settings.clock24h);
  const unit = useApp((s) => s.settings.temperatureUnit);
  const lockAll = useApp((s) => s.settings.lockAll);
  const setOpen = useApp((s) => s.setOpen);
  const on = widget.open;

  return (
    <div className="group relative">
      <button
        type="button"
        onClick={() => onOpen(def.kind)}
        title={def.description}
        aria-label={t("{name} settings", { name: def.name })}
        className={cn(
          "flex w-full flex-col items-center rounded-lg border px-2 pt-3.5 pb-2 transition-colors",
          on
            ? "border-white/6 bg-ink-850 hover:border-white/14"
            : "border-transparent hover:border-white/8 hover:bg-white/3",
        )}
      >
        <WidgetTile
          kind={def.kind}
          size={62}
          accent={tileAccent(def.kind, widget.accent, accent)}
          theme={widget.theme}
          radius={radius}
          config={widget.config}
          clock24h={clock24h}
          unit={unit}
          className={cn(
            "transition-[opacity,filter] duration-200",
            !on && "opacity-35 grayscale group-hover:opacity-70",
          )}
        />
        <span
          className={cn(
            "mt-2 flex max-w-full items-center gap-1 text-[11.5px]",
            on ? "text-ink-200" : "text-ink-500",
          )}
        >
          <span className="truncate">{def.name}</span>
          {on && (widget.locked || lockAll) && <Lock size={9} className="shrink-0 text-ink-500" />}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setOpen(def.kind, !on)}
        aria-pressed={on}
        title={on ? t("Remove from desktop") : t("Add to desktop")}
        aria-label={on ? t("Remove from desktop") : t("Add to desktop")}
        className={cn(
          "absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full transition-colors",
          on ? "bg-(--accent-soft) text-accent-text hover:bg-accent hover:text-on-accent" : "bg-ink-750 text-ink-300 hover:bg-ink-700 hover:text-white",
        )}
      >
        {on ? <Check size={11} strokeWidth={3} /> : <Plus size={12} strokeWidth={2.5} />}
      </button>
    </div>
  );
});
