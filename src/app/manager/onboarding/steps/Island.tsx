import { forwardRef } from "react";
import { Choices, SettingRow, Toggle } from "@/app/manager/ui";
import { IdleFace } from "@/app/manager/preview/IslandPreview";
import { IslandThumb } from "@/app/manager/preview/IslandThumb";
import type { IslandStyle } from "@/shared/types/settings";
import { StepHeader } from "../parts";
import type { Draft, SetDraft } from "../draft";
import { useT } from "@/app/manager/i18n";

const STYLES = [
  { value: "pill", name: "Pill", text: "Floats just below the top edge." },
  { value: "notch", name: "Notch", text: "Hangs from the top edge, like a camera notch." },
] as const satisfies readonly { value: IslandStyle; name: string; text: string }[];

export const Island = forwardRef<HTMLHeadingElement, { draft: Draft; set: SetDraft }>(
  function Island({ draft, set }, ref) {
    const t = useT();
    return (
      <>
        <StepHeader ref={ref} title={t("Dynamic Island")}>
          {t("A small black shape at the top of your screen for what’s playing, timers, the radio and quick answers. Hover it to open.")}
        </StepHeader>

        <Choices<IslandStyle>
          label={t("Shape")}
          value={draft.islandStyle}
          disabled={!draft.island}
          onChange={(v) => set({ islandStyle: v })}
          options={STYLES.map((s) => ({
            value: s.value,
            label: t(s.name),
            text: t(s.text),
            preview: (
              <IslandThumb shape={s.value} scale={1.15} height={116} top={14}>
                <IdleFace show="weather" h24={draft.clock24h} unit={draft.temperatureUnit} />
              </IslandThumb>
            ),
          }))}
        />

        <div className="card mt-4 divide-y divide-white/5">
          <SettingRow
            title={t("Show the Dynamic Island")}
            hint={t("Turn it off if you’d rather keep the top of the screen clear.")}
          >
            <Toggle checked={draft.island} onChange={(v) => set({ island: v })} label={t("Show the Dynamic Island")} />
          </SettingRow>
          <SettingRow title={t("Clipboard peek")} hint={t("Shows what you just copied for a moment.")}>
            <Toggle
              checked={draft.island && draft.islandClipboard}
              onChange={(v) => set({ islandClipboard: v })}
              label={t("Clipboard peek")}
            />
          </SettingRow>
        </div>
      </>
    );
  },
);
