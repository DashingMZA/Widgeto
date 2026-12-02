import { Choices, ConfirmButton, Page, SettingGroup, SettingRow, Toggle } from "@/app/manager/ui";
import { PageIcon } from "@/app/manager/settings/PageIcon";
import { useApp, DEFAULT_SETTINGS } from "@/app/manager/store";
import { setAlwaysOnTop } from "@/app/manager/lib/window";
import { setStartInTray } from "@/app/manager/desktop/startup";
import { LayerPreview } from "@/app/manager/preview/LayerPreview";
import type { Settings } from "@/shared/types/settings";
import { AutostartToggle } from "../controls/AutostartToggle";
import { DataStatus } from "../controls/DataStatus";
import { StartupApps } from "../controls/StartupApps";
import { UpdateStatus } from "../controls/UpdateStatus";
import { useT } from "@/app/manager/i18n";

/** What "Restore defaults" puts back — the sliders, not the startup list someone built. */
const { startupApps: _apps, startupAppsGap: _gap, onboarded: _seen, ...PREFERENCE_DEFAULTS } = DEFAULT_SETTINGS;

export function SystemTab() {
  const t = useT();
  const s = useApp((st) => st.settings);
  const update = useApp((st) => st.update);
  const reset = useApp((st) => st.reset);

  return (
    <Page icon={<PageIcon id="system" size={34} vivid />} title={t("General")} blurb={t("How Widgeto and your widgets behave on your desktop.")}>
      <SettingGroup title={t("Windows")}>
        <SettingRow stack title={t("Desktop layer")} hint={t("Where your widgets sit relative to other windows.")}>
          <Choices<Settings["layer"]>
            label={t("Desktop layer")}
            value={s.layer}
            onChange={(v) => update({ layer: v })}
            options={[
              { value: "desktop", label: t("On the desktop"), preview: <LayerPreview layer="desktop" /> },
              { value: "normal", label: t("Like a window"), preview: <LayerPreview layer="normal" /> },
              { value: "top", label: t("Above everything"), preview: <LayerPreview layer="top" /> },
            ]}
          />
        </SettingRow>
        <SettingRow title={t("Keep this manager above other windows")}>
          <Toggle
            checked={s.managerAlwaysOnTop}
            label={t("Keep this manager above other windows")}
            onChange={(v) => {
              update({ managerAlwaysOnTop: v });
              setAlwaysOnTop(v);
            }}
          />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("Startup")}>
        <SettingRow
          title={t("Launch at login")}
          hint={t("Registers Widgeto with Windows so your widgets are there on boot.")}
        >
          <AutostartToggle />
        </SettingRow>
        <SettingRow
          title={t("Start in the tray")}
          hint={t("Come up as a tray icon instead of opening this window.")}
        >
          <Toggle
            checked={s.startInTray}
            label={t("Start in the tray")}
            onChange={(v) => {
              update({ startInTray: v });
              void setStartInTray(v);
            }}
          />
        </SettingRow>
        <StartupApps />
      </SettingGroup>

      <SettingGroup title={t("Updates and data")}>
        <SettingRow
          title={t("Check for updates automatically")}
          hint={t("Looks for a new version shortly after Widgeto starts.")}
        >
          <Toggle
            checked={s.autoUpdateEnabled}
            label={t("Check for updates automatically")}
            onChange={(v) => update({ autoUpdateEnabled: v })}
          />
        </SettingRow>
        <SettingRow title={t("Check for updates now")}>
          <UpdateStatus />
        </SettingRow>
        <SettingRow
          title={t("Weather and Markets")}
          hint={t("Updates automatically in the background — nothing to install or run.")}
        >
          <DataStatus />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("Reset")}>
        <SettingRow
          title={t("Restore default preferences")}
          hint={t("Keeps your widgets, resets the sliders.")}
        >
          <ConfirmButton confirm={t("Click again to restore")} onConfirm={() => update(PREFERENCE_DEFAULTS)}>
            {t("Restore defaults")}
          </ConfirmButton>
        </SettingRow>
        <SettingRow
          title={t("Reset everything")}
          hint={t("Restore the default widgets and default settings.")}
        >
          <ConfirmButton confirm={t("Click again to reset")} onConfirm={reset}>
            {t("Reset")}
          </ConfirmButton>
        </SettingRow>
      </SettingGroup>
    </Page>
  );
}
