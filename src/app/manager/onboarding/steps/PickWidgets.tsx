import { forwardRef } from "react";
import { Check } from "lucide-react";
import { cn } from "@/app/manager/ui";
import { WIDGETS } from "@/app/manager/widgets/catalogue";
import type { WidgetKind } from "@/shared/types/widget";
import { StepHeader, Tile } from "../parts";
import { PRESETS, presetOf, type Draft, type SetDraft } from "../draft";
import { digits, useT } from "@/app/manager/i18n";

export const PickWidgets = forwardRef<HTMLHeadingElement, { draft: Draft; set: SetDraft }>(
  function PickWidgets({ draft, set }, ref) {
    const t = useT();
    const active = presetOf(draft.picked);

    const toggle = (kind: WidgetKind) => {
      const next = new Set(draft.picked);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      set({ picked: next });
    };

    return (
      <>
        <StepHeader ref={ref} title={t("Pick your widgets")}>
          {t("Start from a set or choose your own. You can add or remove any of them later.")}
        </StepHeader>

        <div className="mb-3.5 flex flex-wrap items-center gap-1.5" role="group" aria-label={t("Presets")}>
          {PRESETS.map((p) => {
            const on = active?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                data-selected={on}
                onClick={() => set({ picked: new Set(p.kinds) })}
                className="btn"
              >
                {t(p.name)}
                <span className="opacity-55 tabular-nums">{digits(p.kinds.length)}</span>
              </button>
            );
          })}
          {!active && draft.picked.size > 0 && (
            <span className="ms-1 text-[11.5px] text-ink-500">{t("Custom")}</span>
          )}
        </div>

        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))" }}>
          {WIDGETS.map((def) => {
            const on = draft.picked.has(def.kind);
            return (
              <button
                key={def.kind}
                type="button"
                aria-pressed={on}
                title={def.description}
                onClick={() => toggle(def.kind)}
                className={cn(
                  "group relative flex flex-col items-center rounded-[20px] px-2 pt-3.5 pb-2.5 transition-[background-color,transform] duration-200 ease-spring active:scale-[0.97]",
                  on ? "bg-ink-850 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]" : "hover:bg-white/4",
                )}
              >
                <Tile
                  kind={def.kind}
                  size={62}
                  className={cn(
                    "transition-[opacity,filter] duration-200",
                    !on && "opacity-35 grayscale group-hover:opacity-70",
                  )}
                />
                <span className={cn("mt-2 max-w-full truncate text-[11.5px]", on ? "text-ink-200" : "text-ink-500")}>
                  {def.name}
                </span>
                <span
                  className={cn(
                    "absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full transition-colors",
                    on ? "bg-(--accent-soft) text-accent-text" : "ring-1 ring-white/20 ring-inset",
                  )}
                >
                  {on && <Check size={11} strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
      </>
    );
  },
);
