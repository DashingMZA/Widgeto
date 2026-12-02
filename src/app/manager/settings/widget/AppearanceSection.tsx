import { useState } from "react";
import { useApp } from "@/app/manager/store";
import { useFrameCommit } from "@/app/manager/lib/frameCommit";
import { lookOf, tileAccent } from "@/shared/widgets/kinds";
import { Choices } from "@/app/manager/ui";
import { AccentSwatches } from "@/app/manager/ui/AccentSwatches";
import { WidgetTile } from "@/app/manager/preview/WidgetTile";
import type { WidgetKind } from "@/shared/types/widget";
import { Field } from "./Field";
import { useT } from "@/app/manager/i18n";

const SWATCHES = [
  "#ff4dd8", "#ff5b2e", "#ffb020", "#3ddc84",
  "#4aa8ff", "#7c6cff", "#ff6b8b", "#e8e8e8",
];

const RAINBOW = "conic-gradient(#ff4dd8,#ff5b2e,#ffb020,#3ddc84,#4aa8ff,#7c6cff,#ff4dd8)";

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

  /**
   * The picker's own value while it is being dragged. It is tracked locally so
   * the input stays controlled and never has an older value pushed back at it
   * mid-drag, while the store — and everything hanging off it — only sees one
   * value per frame.
   */
  const [draft, setDraft] = useState<string | null>(null);
  const commitAccent = useFrameCommit<string>((v) => setAppearance(kind, { accent: v }));

  const pick = (accent: string | undefined) => {
    setDraft(null);
    setAppearance(kind, { accent });
  };

  return (
    <>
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

      <Field label={t("Colour")} hint={t("Tints meters, highlights and progress.")} stack>
        <div className="flex items-center gap-2">
          <AccentSwatches value={accent} onChange={pick} colours={SWATCHES}>
            <label
              className="relative size-4.5 cursor-pointer overflow-hidden rounded-full has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-white/60"
              title={t("Custom colour")}
              style={{ background: RAINBOW }}
            >
              <input
                type="color"
                aria-label={t("Custom colour")}
                value={draft ?? accent}
                onChange={(e) => {
                  setDraft(e.target.value);
                  commitAccent(e.target.value);
                }}
                onBlur={() => setDraft(null)}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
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
