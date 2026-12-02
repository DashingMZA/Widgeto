import type { ArrangeMode } from "@/shared/types/geometry";
import { Choices, Page, Range, SettingGroup, SettingRow, Slot, Toggle } from "@/app/manager/ui";
import { PageIcon } from "@/app/manager/settings/PageIcon";
import { useApp } from "@/app/manager/store";
import { ArrangePreview } from "@/app/manager/preview/ArrangePreview";
import { useT } from "@/app/manager/i18n";

const MODES = [
  { value: "grid", label: "Grid" },
  { value: "columns", label: "Columns" },
  { value: "cascade", label: "Cascade" },
  { value: "ring", label: "Ring" },
] as const satisfies readonly { value: ArrangeMode; label: string }[];

export function LayoutTab() {
  const t = useT();
  const s = useApp((st) => st.settings);
  const update = useApp((st) => st.update);
  const autoArrangeNow = useApp((st) => st.autoArrangeNow);

  return (
    <Page
      icon={<PageIcon id="layout" size={34} vivid />}
      title={t("Layout")}
      blurb={t("Control how your widgets snap, dock and arrange themselves.")}
      preview={
        <div className="grid grid-cols-[256px_minmax(0,1fr)] items-center gap-4" role="img" aria-label={t("Preview")}>
          <ArrangePreview
            mode={s.arrangeMode}
            gap={s.gap}
            margin={s.margin}
            grid={s.snapToGrid ? s.gridSize : undefined}
            dock={s.autoDock ? s.dockThreshold : undefined}
          />
          <ul className="space-y-1.5 text-[11.5px] leading-[1.45] text-ink-500">
            <li className="text-ink-300">{t("{mode}, with {gap}px between widgets", { mode: t(MODES.find((m) => m.value === s.arrangeMode)!.label), gap: s.gap })}</li>
            <li>{s.autoDock ? t("Dashed line: where docked widgets sit. Lighter band: where they are pulled in.") : t("Docking is off.")}</li>
            <li>{s.snapToGrid ? t("Dots: the snapping grid.") : t("Grid snapping is off.")}</li>
          </ul>
        </div>
      }
    >
      <SettingGroup title={t("Arranging")}>
        <SettingRow stack title={t("Arrange mode")}>
          <Choices<ArrangeMode>
            label={t("Arrange mode")}
            value={s.arrangeMode}
            onChange={(v) => update({ arrangeMode: v })}
            options={MODES.map((m) => ({
              value: m.value,
              label: t(m.label),
              preview: <ArrangePreview mode={m.value} gap={24} margin={40} />,
            }))}
          />
        </SettingRow>
        <SettingRow title={t("Spacing between widgets")}>
          <Slot>
            <Range
              label={t("Spacing between widgets")}
              min={0}
              max={48}
              value={s.gap}
              onChange={(v) => update({ gap: v })}
              format={(v) => `${v}px`}
            />
          </Slot>
        </SettingRow>
        <SettingRow
          title={t("Re-arrange automatically")}
          hint={t("Re-pack the board whenever a widget is added or resized.")}
        >
          <Toggle checked={s.autoArrange} onChange={(v) => update({ autoArrange: v })} label={t("Re-arrange automatically")} />
        </SettingRow>
        <SettingRow title={t("Arrange now")} hint={t("Apply the current mode to every visible widget.")}>
          <button className="btn" disabled={s.lockAll} onClick={() => autoArrangeNow()}>
            {t("Arrange desktop")}
          </button>
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("Docking")}>
        <SettingRow
          title={t("Auto-dock to corners")}
          hint={t("Widgets snap magnetically to the 9 dock zones.")}
        >
          <Toggle checked={s.autoDock} onChange={(v) => update({ autoDock: v })} label={t("Auto-dock to corners")} />
        </SettingRow>
        <SettingRow
          title={t("Dock pull distance")}
          hint={t("How close a widget must get before it is captured.")}
        >
          <Slot>
            <Range
              label={t("Dock pull distance")}
              disabled={!s.autoDock}
              min={16}
              max={140}
              value={s.dockThreshold}
              onChange={(v) => update({ dockThreshold: v })}
              format={(v) => `${v}px`}
            />
          </Slot>
        </SettingRow>
        <SettingRow title={t("Screen margin")} hint={t("Gap kept between docked widgets and the edge.")}>
          <Slot>
            <Range
              label={t("Screen margin")}
              min={0}
              max={80}
              value={s.margin}
              onChange={(v) => update({ margin: v })}
              format={(v) => `${v}px`}
            />
          </Slot>
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("Snapping")}>
        <SettingRow title={t("Alignment guides")} hint={t("Snap edges and centres to nearby widgets.")}>
          <Toggle checked={s.alignGuides} onChange={(v) => update({ alignGuides: v })} label={t("Alignment guides")} />
        </SettingRow>
        <SettingRow title={t("Snap to grid")}>
          <Toggle checked={s.snapToGrid} onChange={(v) => update({ snapToGrid: v })} label={t("Snap to grid")} />
        </SettingRow>
        <SettingRow title={t("Grid size")}>
          <Slot>
            <Range
              label={t("Grid size")}
              disabled={!s.snapToGrid}
              min={2}
              max={40}
              step={2}
              value={s.gridSize}
              onChange={(v) => update({ gridSize: v })}
              format={(v) => `${v}px`}
            />
          </Slot>
        </SettingRow>
        <SettingRow title={t("Lock all widgets")} hint={t("Freeze the whole board so nothing moves.")}>
          <Toggle checked={s.lockAll} onChange={(v) => update({ lockAll: v })} label={t("Lock all widgets")} />
        </SettingRow>
      </SettingGroup>
    </Page>
  );
}
