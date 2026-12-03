import { FolderOpen, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Page, Picker, Segmented, SettingGroup, SettingRow, Toggle } from "@/app/manager/ui";
import { PageIcon } from "@/app/manager/settings/PageIcon";
import { useApp } from "@/app/manager/store";
import { digits, useT } from "@/app/manager/i18n";
import {
  captureFolder, listMics, openCaptureFolder,
  type CaptureKind, type MicName, type RecQuality, type VoiceFormat,
} from "@/shared/ipc/capture";
import { isTauri } from "@/shared/lib/env";
import { CaptureKeys } from "../controls/CaptureKeys";

/** The picker's value for "whichever Windows uses". */
const FOLLOW = "@default";

export function CaptureTab() {
  const t = useT();
  const s = useApp((st) => st.settings);
  const update = useApp((st) => st.update);

  return (
    <Page
      icon={<PageIcon id="capture" size={34} vivid />}
      title={t("Capture")}
      blurb={t("Screenshots, recordings, colours and the microphone, all from the island’s Capture tab.")}
    >
      <SettingGroup title={t("Where things are saved")}>
        <FolderRow kind="shot" field="shotFolder" title={t("Screenshots")} />
        <FolderRow kind="video" field="videoFolder" title={t("Screen recordings")} />
        <FolderRow kind="voice" field="voiceFolder" title={t("Voice recordings")} />
      </SettingGroup>

      <SettingGroup title={t("Screen recording")}>
        <SettingRow title={t("Quality")} hint={t("Higher is sharper, and makes larger files.")}>
          <Segmented<RecQuality>
            label={t("Quality")}
            value={s.recQuality}
            onChange={(v) => update({ recQuality: v })}
            options={[
              { value: "low", label: t("Small file") },
              { value: "medium", label: t("Balanced") },
              { value: "high", label: t("Sharpest") },
            ]}
          />
        </SettingRow>
        <SettingRow title={t("Frames per second")} hint={t("60 is smoother for games and video, and works the graphics card harder.")}>
          <Segmented<"30" | "60">
            label={t("Frames per second")}
            value={s.recFps === 60 ? "60" : "30"}
            onChange={(v) => update({ recFps: v === "60" ? 60 : 30 })}
            options={[
              { value: "30", label: digits(30) },
              { value: "60", label: digits(60) },
            ]}
          />
        </SettingRow>
        <SettingRow title={t("Show the pointer")}>
          <Toggle checked={s.recCursor} onChange={(v) => update({ recCursor: v })} label={t("Show the pointer")} />
        </SettingRow>
        <SettingRow title={t("Count down first")} hint={t("Three seconds to get ready.")}>
          <Toggle checked={s.recCountdown} onChange={(v) => update({ recCountdown: v })} label={t("Count down first")} />
        </SettingRow>
        <SettingRow title={t("Record what the PC is playing")}>
          <Toggle checked={s.recSystem} onChange={(v) => update({ recSystem: v })} label={t("Record what the PC is playing")} />
        </SettingRow>
        <SettingRow title={t("Record the microphone")}>
          <Toggle checked={s.recMic} onChange={(v) => update({ recMic: v })} label={t("Record the microphone")} />
        </SettingRow>
        <SettingRow
          title={t("Leave the island out")}
          hint={t("Keeps the island out of screenshots and recordings while it stays on your screen.")}
        >
          <Toggle
            checked={s.captureHideIsland}
            onChange={(v) => update({ captureHideIsland: v })}
            label={t("Leave the island out")}
          />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("Voice recording")}>
        <MicRow />
        <SettingRow title={t("Format")} hint={t("M4A is small and plays everywhere. WAV is untouched sound, about ten times larger.")}>
          <Segmented<VoiceFormat>
            label={t("Format")}
            value={s.voiceFormat}
            onChange={(v) => update({ voiceFormat: v })}
            options={[
              { value: "m4a", label: "M4A" },
              { value: "wav", label: "WAV" },
            ]}
          />
        </SettingRow>
        <SettingRow title={t("Include what the PC is playing")} hint={t("Say, the other side of a call.")}>
          <Toggle
            checked={s.voiceSystem}
            onChange={(v) => update({ voiceSystem: v })}
            label={t("Include what the PC is playing")}
          />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title={t("Shortcuts")}>
        <CaptureKeys />
      </SettingGroup>
    </Page>
  );
}

function FolderRow({ kind, field, title }: {
  kind: CaptureKind;
  field: "shotFolder" | "videoFolder" | "voiceFolder";
  title: string;
}) {
  const t = useT();
  const chosen = useApp((st) => st.settings[field]);
  const update = useApp((st) => st.update);
  const [path, setPath] = useState(chosen);
  useEffect(() => {
    let alive = true;
    if (isTauri()) void captureFolder(kind, chosen).then((p) => alive && setPath(p), () => {});
    return () => {
      alive = false;
    };
  }, [kind, chosen]);

  const browse = async () => {
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const picked = await open({ directory: true, defaultPath: path || undefined });
      if (typeof picked === "string") update({ [field]: picked });
    } catch {
      /* the folder dialog is only available in the desktop app */
    }
  };

  return (
    <SettingRow title={title} hint={path || "—"}>
      <div className="flex items-center gap-1">
        {chosen && (
          <button
            className="btn btn-ghost size-7 px-0"
            title={t("Use the usual folder")}
            aria-label={t("Use the usual folder")}
            onClick={() => update({ [field]: "" })}
          >
            <RotateCcw size={12} />
          </button>
        )}
        <button
          className="btn btn-ghost size-7 px-0"
          title={t("Open folder")}
          aria-label={t("Open folder")}
          onClick={() => void openCaptureFolder(kind, chosen).catch(() => {})}
        >
          <FolderOpen size={13} />
        </button>
        <button className="btn" onClick={() => void browse()}>
          {t("Change…")}
        </button>
      </div>
    </SettingRow>
  );
}

function MicRow() {
  const t = useT();
  const saved = useApp((st) => st.settings.recMicId);
  const update = useApp((st) => st.update);
  const [mics, setMics] = useState<MicName[]>([]);
  useEffect(() => {
    let alive = true;
    if (isTauri()) void listMics().then((m) => alive && setMics(m), () => {});
    return () => {
      alive = false;
    };
  }, []);

  const options = [
    { value: FOLLOW, label: t("The one Windows uses") },
    ...mics.map((m) => ({ value: m.id, label: m.name })),
  ];
  if (saved && !mics.some((m) => m.id === saved)) options.push({ value: saved, label: t("Disconnected microphone") });

  return (
    <SettingRow title={t("Microphone")} hint={t("For voice and screen recordings.")}>
      <Picker
        value={saved ?? FOLLOW}
        onChange={(v) => update({ recMicId: v === FOLLOW ? null : v })}
        options={options}
      />
    </SettingRow>
  );
}
