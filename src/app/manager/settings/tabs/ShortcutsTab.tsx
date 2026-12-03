import { Page, SettingGroup, SettingRow } from "@/app/manager/ui";
import { PageIcon } from "@/app/manager/settings/PageIcon";
import { CaptureKeys } from "../controls/CaptureKeys";
import { HotkeyField } from "../controls/HotkeyField";
import { SHORTCUTS } from "../tabs";
import { useT } from "@/app/manager/i18n";

export function ShortcutsTab() {
  const t = useT();
  return (
    <Page icon={<PageIcon id="shortcuts" size={34} vivid />} title={t("Shortcuts")} blurb={t("Everything you can do without touching the mouse.")}>
      <SettingGroup title={t("Anywhere in Windows")}>
        <SettingRow
          title={t("Quick capture")}
          hint={t("Opens a one-line bar that appends to your Notes widget.")}
        >
          <HotkeyField field="captureHotkey" />
        </SettingRow>
        <SettingRow title={t("Ask AI")} hint={t("Opens the island on its Ask tab, ready to type.")}>
          <HotkeyField field="aiHotkey" />
        </SettingRow>
        <SettingRow
          title={t("Tuck the island away")}
          hint={t("Folds the island into a slim handle on the top edge. Press again, click the handle or right-click it to bring it back.")}
        >
          <HotkeyField field="islandTuckHotkey" />
        </SettingRow>
        <SettingRow
          title={t("Copy text from the screen")}
          hint={t("Drag a box over any text, even in a picture or video, to copy it. Read on this PC, in the languages Windows can recognise.")}
        >
          <HotkeyField field="islandOcrHotkey" />
        </SettingRow>
        <CaptureKeys />
      </SettingGroup>

      <SettingGroup title={t("In this window")}>
        {SHORTCUTS.map((k) => (
          <SettingRow key={k.combo} title={t(k.what)}>
            <span dir="ltr" className="flex gap-1">
              {k.combo.split("+").map((part) => (
                <kbd key={part} className="kbd">{part}</kbd>
              ))}
            </span>
          </SettingRow>
        ))}
      </SettingGroup>
    </Page>
  );
}
