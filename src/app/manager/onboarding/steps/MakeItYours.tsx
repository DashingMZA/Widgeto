import { forwardRef } from "react";
import { Segmented, SettingRow } from "@/app/manager/ui";
import { AccentSwatches } from "@/app/manager/ui/AccentSwatches";
import { useApp } from "@/app/manager/store";
import { StepHeader, Tile } from "../parts";
import type { Draft, SetDraft } from "../draft";
import { digits, useT } from "@/app/manager/i18n";

export const MakeItYours = forwardRef<HTMLHeadingElement, { draft: Draft; set: SetDraft }>(
  function MakeItYours({ draft, set }, ref) {
    const t = useT();
    const accent = useApp((s) => s.settings.accent);
    const update = useApp((s) => s.update);

    return (
      <>
        <StepHeader ref={ref} title={t("Make it yours")}>
          {t("Pick an accent and the formats your widgets use. The preview updates as you go.")}
        </StepHeader>

        <div
          className="stage mb-4 flex h-40 items-center justify-center gap-4"
          role="img"
          aria-label={t("Preview")}
        >
          {(["clock", "weather", "calendar", "system"] as const).map((kind) => (
            <Tile key={kind} kind={kind} size={110} clock24h={draft.clock24h} unit={draft.temperatureUnit} />
          ))}
        </div>

        <div className="card divide-y divide-white/5">
          <SettingRow title={t("Accent colour")}>
            <AccentSwatches value={accent} onChange={(c) => update({ accent: c })} />
          </SettingRow>
          <SettingRow title={t("Clock")}>
            <Segmented
              label={t("Clock")}
              value={draft.clock24h ? "24" : "12"}
              onChange={(v) => set({ clock24h: v === "24" })}
              options={[
                { value: "24", label: digits("21:41"), title: t("24-hour") },
                { value: "12", label: `${digits("9:41")} ${t("PM")}`, title: t("12-hour") },
              ]}
            />
          </SettingRow>
          <SettingRow title={t("Temperature")}>
            <Segmented
              label={t("Temperature")}
              value={draft.temperatureUnit}
              onChange={(v) => set({ temperatureUnit: v })}
              options={[
                { value: "C", label: `${digits(22)} °C`, title: t("Celsius") },
                { value: "F", label: `${digits(72)} °F`, title: t("Fahrenheit") },
              ]}
            />
          </SettingRow>
        </div>
      </>
    );
  },
);
