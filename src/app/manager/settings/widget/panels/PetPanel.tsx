import { useApp } from "@/app/manager/store";
import { configOf } from "@/shared/widgets/config";
import type { WidgetKind } from "@/shared/types/widget";
import { Field } from "../Field";
import { Choices, Range, Toggle } from "@/app/manager/ui";
import { WidgetTile } from "@/app/manager/preview/WidgetTile";
import { useT } from "@/app/manager/i18n";

/** Pink: where the colour starts when it is first picked. */
const FIRST_HUE = 320;

export function PetPanel({ kind }: { kind: WidgetKind }) {
  const t = useT();
  const stored = useApp((s) => s.widgets.find((w) => w.kind === kind)?.config);
  const theme = useApp((s) => s.widgets.find((w) => w.kind === kind)?.theme);
  const setConfig = useApp((s) => s.setConfig);
  const c = configOf("pet", stored);

  return (
    <>
      <Field label={t("Species")} stack>
        <Choices
          label={t("Species")}
          value={c.species}
          onChange={(species) => setConfig(kind, { species })}
          options={(["cat", "bun", "blob", "fox"] as const).map((sp) => ({
            value: sp,
            label: t(sp),
            preview: (
              <span className="grid place-items-center rounded-[12px] bg-black/25 py-2">
                <WidgetTile
                  kind="pet"
                  size={64}
                  accent="transparent"
                  theme={theme}
                  config={{ ...c, species: sp }}
                />
              </span>
            ),
          }))}
        />
      </Field>
      <Field label={t("Name")}>
        <input
          className="field w-32"
          dir="auto"
          value={c.name}
          maxLength={14}
          onChange={(e) => setConfig(kind, { name: e.target.value })}
        />
      </Field>
      <Field label={t("Natural colours")} hint={t("The animal's own coat. Turn it off to pick a colour.")}>
        <Toggle
          checked={c.hue === null}
          onChange={(v) => setConfig(kind, { hue: v ? null : FIRST_HUE })}
          label={t("Natural colours")}
        />
      </Field>
      {c.hue !== null && (
        <Field label={t("Colour")}>
          <div className="w-38">
            <Range
              min={0}
              max={359}
              value={c.hue}
              onChange={(v) => setConfig(kind, { hue: v })}
              format={(v) => `${v}°`}
            />
          </div>
        </Field>
      )}
    </>
  );
}
