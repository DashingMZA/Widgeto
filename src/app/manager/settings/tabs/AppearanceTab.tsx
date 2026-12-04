import { Page, Picker, Range, Segmented, SettingGroup, SettingRow, Slot, Toggle } from "@/app/manager/ui";
import { PageIcon } from "@/app/manager/settings/PageIcon";
import { useApp } from "@/app/manager/store";
import { AccentSwatches } from "@/app/manager/ui/AccentSwatches";
import { ColourButton } from "@/app/manager/ui/ColourButton";
import { ACCENTS } from "@/app/manager/ui/accents";
import { WidgetTile } from "@/app/manager/preview/WidgetTile";
import { LowMemoryToggle } from "../controls/LowMemoryToggle";
import type { LangSetting } from "@/shared/i18n/locale";
import { tileAccent } from "@/shared/widgets/kinds";
import type { WidgetKind } from "@/shared/types/widget";
import { digits, useT } from "@/app/manager/i18n";

export function AppearanceTab() {
  const t = useT();
  const s = useApp((st) => st.settings);
  const update = useApp((st) => st.update);

  return (
    <Page
      icon={<PageIcon id="appearance" size={34} vivid />}
      title={t("Appearance")}
      blurb={t("How your widgets look on the desktop.")}
      preview={<TilesPreview />}
    >
      <SettingGroup title={t("Tiles")}>
        <SettingRow title={t("Accent colour")} hint={t("Tints your widgets, the island and this window.")}>
          <AccentSwatches value={s.accent} onChange={(accent) => update({ accent })}>
            <ColourButton
              value={s.accent}
              onChange={(accent) => update({ accent })}
              custom={!ACCENTS.some((c) => c.toLowerCase() === s.accent.toLowerCase())}
            />
          </AccentSwatches>
        </SettingRow>
        <SettingRow title={t("Corner radius")}>
          <Slot>
            <Range
              label={t("Corner radius")}
              min={8}
              max={48}
              value={s.radius}
              onChange={(v) => update({ radius: v })}
              format={(v) => `${v}px`}
            />
          </Slot>
        </SettingRow>
        <SettingRow title={t("Tile opacity")} hint={t("Below 100% the tiles turn to glass.")}>
          <Slot>
            <Range
              label={t("Tile opacity")}
              min={0.3}
              max={1}
              step={0.02}
              value={s.widgetAlpha}
              onChange={(v) => update({ widgetAlpha: v })}
              format={(v) => `${Math.round(v * 100)}%`}
            />
          </Slot>
        </SettingRow>
        <SettingRow
          title={t("Background blur")}
          hint={
            s.lowMemory
              ? t("Off while Low-memory mode is on.")
              : t("Only applies when tiles are translucent.")
          }
        >
          <Toggle checked={s.blur} onChange={(v) => update({ blur: v })} label={t("Background blur")} />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("Language and formats")}>
        <SettingRow title={t("Language")} hint={t("System follows the Windows display language.")}>
          <Picker<LangSetting>
            value={s.language}
            onChange={(v) => update({ language: v })}
            options={[
              { value: "system", label: t("System") },
              // each language is named in itself, so it can be found from either
              { value: "en", label: "English" },
              { value: "fa", label: "فارسی" },
            ]}
          />
        </SettingRow>
        <SettingRow title={t("Clock")}>
          <Segmented
            label={t("Clock")}
            value={s.clock24h ? "24" : "12"}
            onChange={(v) => update({ clock24h: v === "24" })}
            options={[
              { value: "24", label: digits("21:41"), title: t("24-hour") },
              { value: "12", label: `${digits("9:41")} ${t("PM")}`, title: t("12-hour") },
            ]}
          />
        </SettingRow>
        <SettingRow title={t("Temperature unit")}>
          <Segmented
            label={t("Temperature unit")}
            value={s.temperatureUnit}
            onChange={(v) => update({ temperatureUnit: v })}
            options={[
              { value: "C", label: `${digits(22)} °C`, title: t("Celsius") },
              { value: "F", label: `${digits(72)} °F`, title: t("Fahrenheit") },
            ]}
          />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("Performance")}>
        <SettingRow title={t("Reduce motion")} hint={t("Disable springs and micro-animations.")}>
          <Toggle checked={s.reduceMotion} onChange={(v) => update({ reduceMotion: v })} label={t("Reduce motion")} />
        </SettingRow>
        <SettingRow
          title={t("Power saver")}
          hint={t("Stretches every widget's refresh interval fourfold.")}
        >
          <Picker
            value={s.powerSaver}
            onChange={(v) => update({ powerSaver: v })}
            options={[
              { value: "onBattery", label: t("On battery") },
              { value: "always", label: t("Always") },
              { value: "off", label: t("Off") },
            ]}
          />
        </SettingRow>
        <SettingRow
          title={t("Low-memory mode")}
          hint={t("Drops the tile blur, stretches every poll further, and hands compositing back to the CPU — about a quarter less memory, for slightly heavier animation. Takes full effect after a restart.")}
        >
          <LowMemoryToggle />
        </SettingRow>
      </SettingGroup>
    </Page>
  );
}

const SHOWN: WidgetKind[] = ["weather", "calendar", "system", "clock"];

/** Four tiles on a wallpaper, so opacity and blur have something behind them. */
function TilesPreview() {
  const t = useT();
  const s = useApp((st) => st.settings);
  const widgets = useApp((st) => st.widgets);
  return (
    <div
      className="stage flex h-37 items-center justify-center gap-4"
      role="img"
      aria-label={t("Preview")}
    >
      {SHOWN.map((kind) => {
        const w = widgets.find((x) => x.kind === kind);
        return (
          <WidgetTile
            key={kind}
            kind={kind}
            size={104}
            accent={tileAccent(kind, w?.accent, s.accent)}
            theme={w?.theme}
            radius={s.radius}
            alpha={s.widgetAlpha}
            blur={s.blur && !s.lowMemory}
            config={w?.config}
            clock24h={s.clock24h}
            unit={s.temperatureUnit}
          />
        );
      })}
    </div>
  );
}
