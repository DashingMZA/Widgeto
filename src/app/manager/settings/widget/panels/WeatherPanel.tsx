import { useApp } from "@/app/manager/store";
import { configOf } from "@/shared/widgets/config";
import type { WidgetKind } from "@/shared/types/widget";
import { Field } from "../Field";
import { CityPicker } from "../../controls/CityPicker";
import { useT } from "@/app/manager/i18n";

export function WeatherPanel({ kind }: { kind: WidgetKind }) {
  const t = useT();
  const stored = useApp((s) => s.widgets.find((w) => w.kind === kind)?.config);
  const setConfig = useApp((s) => s.setConfig);
  const c = configOf("weather", stored);

  return (
    <Field label={t("City")} hint={t("Search and pick from the list.")}>
      <CityPicker value={c} onPick={(city) => setConfig(kind, city)} />
    </Field>
  );
}
