import { SettingRow } from "@/app/manager/ui";
import { useT } from "@/app/manager/i18n";
import { HotkeyField } from "./HotkeyField";

const KEYS = [
  { field: "shotHotkey", title: "Take a screenshot", hint: "Drag over an area, click a window, or press Enter for the whole screen." },
  { field: "recHotkey", title: "Record the screen", hint: "Press again to stop and save." },
  { field: "voiceHotkey", title: "Record your voice", hint: "Press again to stop and save." },
  { field: "colourHotkey", title: "Pick a colour", hint: "Copies the colour under the pointer." },
  { field: "micHotkey", title: "Mute the microphone", hint: "Mutes every microphone, for every app. Works with the island off too." },
] as const;

/** The capture shortcuts, shown on the Capture page and among all the others. */
export function CaptureKeys() {
  const t = useT();
  return KEYS.map((k) => (
    <SettingRow key={k.field} title={t(k.title)} hint={t(k.hint)}>
      <HotkeyField field={k.field} />
    </SettingRow>
  ));
}
