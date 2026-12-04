import { useEffect, useRef, useState } from "react";
import { RotateCcw, X } from "lucide-react";
import { useApp, DEFAULT_SETTINGS } from "@/app/manager/store";
import { bindCaptureHotkey } from "@/app/manager/desktop/captureWindow";
import { bindHotkey } from "@/app/manager/desktop/hotkeys";
import { askIsland, bindActHotkey, bindMicHotkey, bindOcrHotkey, bindTuckHotkey } from "@/app/manager/desktop/island";
import { isTauri } from "@/shared/lib/env";
import { cn } from "@/app/manager/ui";
import { useT } from "@/app/manager/i18n";

type Field =
  | "captureHotkey" | "aiHotkey" | "islandTuckHotkey" | "islandOcrHotkey"
  | "shotHotkey" | "recHotkey" | "voiceHotkey" | "colourHotkey" | "micHotkey";

const BIND: Record<Field, (accel: string) => Promise<boolean>> = {
  captureHotkey: bindCaptureHotkey,
  aiHotkey: (accel) => bindHotkey("ask", accel, () => void askIsland()),
  islandTuckHotkey: bindTuckHotkey,
  islandOcrHotkey: bindOcrHotkey,
  shotHotkey: (accel) => bindActHotkey("shot", accel),
  recHotkey: (accel) => bindActHotkey("record", accel),
  voiceHotkey: (accel) => bindActHotkey("voice", accel),
  colourHotkey: (accel) => bindActHotkey("colour", accel),
  micHotkey: bindMicHotkey,
};

/** "CommandOrControl+Shift+N" as the keys on the keyboard. */
const SHOWN: Record<string, string> = {
  CommandOrControl: "Ctrl", CmdOrCtrl: "Ctrl", Control: "Ctrl", Super: "Win",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
  Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'", Minus: "-", Equal: "=",
  BracketLeft: "[", BracketRight: "]", Backslash: "\\", Backquote: "`",
};
const keysOf = (accel: string) => accel.split("+").filter(Boolean).map((k) => SHOWN[k] ?? k);

const MODIFIER = new Set(["Control", "Shift", "Alt", "Meta"]);

/** The key itself, named the way the global-shortcut plugin spells it. */
const keyName = (code: string) => code.replace(/^Key(?=[A-Z]$)/, "").replace(/^Digit(?=\d$)/, "");

const modifiersOf = (e: React.KeyboardEvent) => [
  ...(e.ctrlKey ? ["CommandOrControl"] : []),
  ...(e.altKey ? ["Alt"] : []),
  ...(e.shiftKey ? ["Shift"] : []),
];

/**
 * A shortcut you set by pressing it. The combination is only kept once it
 * actually binds — another app may already own it, and silently keeping a dead
 * shortcut in settings would be worse than saying so.
 */
export function HotkeyField({ field }: { field: Field }) {
  const t = useT();
  const saved = useApp((st) => st.settings[field]);
  const update = useApp((st) => st.update);
  const [held, setHeld] = useState<string[] | null>(null);
  const [taken, setTaken] = useState(false);
  const recording = held !== null;
  const recordingRef = useRef(false);
  recordingRef.current = recording;

  const start = () => {
    setTaken(false);
    setHeld([]);
    // let go of the current one, so pressing it again reaches this window
    void BIND[field]("");
  };

  const cancel = () => {
    if (!recordingRef.current) return;
    setHeld(null);
    void BIND[field](useApp.getState().settings[field]);
  };

  const commit = async (accel: string) => {
    setHeld(null);
    recordingRef.current = false;
    if (accel === "") {
      update({ [field]: "" });
      return void BIND[field]("");
    }
    // nothing can bind outside the desktop app; keep it there as given
    const ok = !isTauri() || (await BIND[field](accel));
    setTaken(!ok);
    if (ok) update({ [field]: accel });
    else if (saved) void BIND[field](saved);
  };

  // leaving the page mid-recording must not leave the shortcut unbound
  useEffect(() => cancel, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!recording || e.key === "Tab") return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") return cancel();
    const mods = modifiersOf(e);
    if (MODIFIER.has(e.key)) return setHeld(mods);
    // a bare letter would take that key away from every other app
    if (!mods.some((m) => m !== "Shift") && !/^F\d+$/.test(e.code)) return;
    void commit([...mods, keyName(e.code)].join("+"));
  };

  const isDefault = saved === DEFAULT_SETTINGS[field];

  return (
    <div className="flex items-center gap-1">
      {taken && <span className="me-1 text-[11px] text-[#f3a6a0]">{t("in use by another app")}</span>}
      <button
        type="button"
        dir="ltr"
        onClick={() => (recording ? cancel() : start())}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => recording && MODIFIER.has(e.key) && setHeld(modifiersOf(e))}
        onBlur={cancel}
        aria-label={recording ? t("Press a shortcut") : `${keysOf(saved).join(" ")} — ${t("change shortcut")}`}
        className={cn(
          "flex h-8 min-w-32 items-center justify-center gap-1 rounded-full border px-2 transition-colors",
          recording ? "border-white/45 bg-black/30" : "border-white/10 bg-black/20 hover:border-white/20",
        )}
      >
        {recording ? (
          held.length ? (
            held.map((k) => <kbd key={k} className="kbd">{SHOWN[k] ?? k}</kbd>)
          ) : (
            <span dir="auto" className="px-1 text-[11.5px] text-ink-400">{t("Press a shortcut")}</span>
          )
        ) : saved ? (
          keysOf(saved).map((k) => <kbd key={k} className="kbd">{k}</kbd>)
        ) : (
          <span dir="auto" className="px-1 text-[11.5px] text-ink-500">{t("Not set")}</span>
        )}
      </button>
      {saved ? (
        <button
          className="btn btn-ghost size-7 px-0"
          title={t("Turn off")}
          aria-label={t("Turn off")}
          onClick={() => void commit("")}
        >
          <X size={13} />
        </button>
      ) : (
        !isDefault && (
          <button
            className="btn btn-ghost size-7 px-0"
            title={t("Restore default")}
            aria-label={t("Restore default")}
            onClick={() => void commit(DEFAULT_SETTINGS[field])}
          >
            <RotateCcw size={12} />
          </button>
        )
      )}
    </div>
  );
}
