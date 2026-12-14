import { useApp } from "@/app/manager/store";
import { configOf } from "@/shared/widgets/config";
import type { WidgetKind } from "@/shared/types/widget";
import { Field } from "../Field";
import { CityPicker } from "../../controls/CityPicker";
import { useT } from "@/app/manager/i18n";
import { Choices } from "@/app/manager/ui";
import { WidgetTile } from "@/app/manager/preview/WidgetTile";
import { tileAccent } from "@/shared/widgets/kinds";

const DESIGNS = [
  { value: "words", label: "Words" },
  { value: "sky", label: "Sky" },
] as const;

export function WeatherPanel({ kind }: { kind: WidgetKind }) {
  const t = useT();
  const stored = useApp((s) => s.widgets.find((w) => w.kind === kind)?.config);
  const theme = useApp((s) => s.widgets.find((w) => w.kind === kind)?.theme);
  const own = useApp((s) => s.widgets.find((w) => w.kind === kind)?.accent);
  const accent = tileAccent(kind, own, useApp((s) => s.settings.accent));
  const unit = useApp((s) => s.settings.temperatureUnit);
  const setConfig = useApp((s) => s.setConfig);
  const c = configOf("weather", stored);

  return (
    <>
      <Field label={t("Design")} stack>
        <div className="max-w-64">
          <Choices
            label={t("Design")}
            value={c.style}
            onChange={(style) => setConfig(kind, { style })}
            options={DESIGNS.map((d) => ({
              value: d.value,
              label: t(d.label),
              preview: (
                <span className="stage grid place-items-center py-2.5">
                  <WidgetTile kind="weather" size={78} accent={accent} theme={theme} unit={unit} config={{ ...c, style: d.value }} />
                </span>
              ),
            }))}
          />
        </div>
      </Field>
      <Field label={t("City")} hint={t("Search and pick from the list.")}>
        <CityPicker value={c} onPick={(city) => setConfig(kind, city)} />
      </Field>
    </>
  );
}
