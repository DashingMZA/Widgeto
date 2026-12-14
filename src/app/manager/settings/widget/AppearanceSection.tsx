import { useApp } from "@/app/manager/store";
import { lookOf, tileAccent } from "@/shared/widgets/kinds";
import { paintsGround } from "@/shared/widgets/config";
import { Choices } from "@/app/manager/ui";
import { AccentSwatches } from "@/app/manager/ui/AccentSwatches";
import { ColourButton } from "@/app/manager/ui/ColourButton";
import { WidgetTile } from "@/app/manager/preview/WidgetTile";
import type { WidgetKind } from "@/shared/types/widget";
import { Field } from "./Field";
import { useT } from "@/app/manager/i18n";

const SWATCHES = [
  "#ff4dd8", "#ff5b2e", "#ffb020", "#3ddc84",
  "#4aa8ff", "#7c6cff", "#ff6b8b", "#e8e8e8",
];

/** Colour and ground, offered for every widget. */
export function AppearanceSection({ kind }: { kind: WidgetKind }) {
  const t = useT();
  // Narrow selectors rather than the widget record: this section is open
  // while the widget is being dragged around the desktop, and subscribing to
  // the whole object re-rendered it on every frame of the drag.
  const accentOverride = useApp((s) => s.widgets.find((i) => i.kind === kind)?.accent);
  const themeOverride = useApp((s) => s.widgets.find((i) => i.kind === kind)?.theme);
  const config = useApp((s) => s.widgets.find((i) => i.kind === kind)?.config);
  const globalAccent = useApp((s) => s.settings.accent);
  const radius = useApp((s) => s.settings.radius);
  const clock24h = useApp((s) => s.settings.clock24h);
  const unit = useApp((s) => s.settings.temperatureUnit);
  const setAppearance = useApp((s) => s.setAppearance);

  const def = lookOf(kind);
  const accent = tileAccent(kind, accentOverride, globalAccent);
  const theme = themeOverride ?? def.theme;

  const pick = (accent: string | undefined) => setAppearance(kind, { accent });

  return (
    <>
      {!paintsGround(kind, config) && (
      <Field label={t("Ground")} stack>
        <div className="max-w-52">
          <Choices<"dark" | "light">
            label={t("Ground")}
            value={theme}
            onChange={(v) => setAppearance(kind, { theme: v })}
            options={(["dark", "light"] as const).map((g) => ({
              value: g,
              label: t(g),
              preview: (
                <span className="stage grid place-items-center py-2.5">
                  <WidgetTile
                    kind={kind}
                    size={52}
                    accent={accent}
                    theme={g}
                    radius={radius}
                    config={config}
                    clock24h={clock24h}
                    unit={unit}
                  />
                </span>
              ),
            }))}
          />
        </div>
      </Field>
      )}

      <Field label={t("Colour")} hint={t("Tints meters, highlights and progress.")} stack>
        <div className="flex items-center gap-2">
          <AccentSwatches value={accent} onChange={pick} colours={SWATCHES}>
            <ColourButton
              value={accent}
              onChange={pick}
              custom={!SWATCHES.some((c) => c.toLowerCase() === accent.toLowerCase())}
            />
          </AccentSwatches>
          {accentOverride && (
            <button className="btn btn-ghost ms-auto h-6" onClick={() => pick(undefined)}>
              {t("Reset")}
            </button>
          )}
        </div>
      </Field>
    </>
  );
}
