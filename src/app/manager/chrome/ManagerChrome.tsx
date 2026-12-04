import { Minus, Pin, Square, X } from "lucide-react";
import { useApp } from "@/app/manager/store";
import { Tip, cn } from "@/app/manager/ui";
import { isTauri } from "@/shared/lib/env";
import { winClose, winMinimize, winToggleMax } from "@/app/manager/lib/window";
import { useT } from "@/app/manager/i18n";

export default function ManagerChrome({
  minimal = false,
}: {
  /** during first-run setup: just the name and the window buttons */
  minimal?: boolean;
}) {
  const t = useT();
  const pinned = useApp((st) => st.settings.managerAlwaysOnTop);
  const update = useApp((st) => st.update);

  return (
    // a window title bar: name on the left, window buttons on the right, in
    // every language — only the words inside it are translated
    <header dir="ltr" className="app-drag relative z-600 flex h-9 shrink-0 items-center">
      {/* the name hangs from the top edge in a black notch, the island's own shape */}
      <div className="title-notch">
        <Mark size={12} />
        <span className="text-[11.5px] font-semibold tracking-[-0.01em] text-white">Widgeto</span>
      </div>

      <div className="flex-1" />

      <div className="no-drag flex h-full items-center">
        {!minimal && (
          <Tip label={t("Keep this manager above other windows")}>
            <button
              aria-label={t("Keep this manager above other windows")}
              aria-pressed={pinned}
              className={cn(
                "grid size-7 place-items-center rounded-full transition-colors hover:bg-white/8 hover:text-ink-100",
                pinned ? "text-accent-text" : "text-ink-500",
              )}
              onClick={() => update({ managerAlwaysOnTop: !pinned })}
            >
              <Pin size={13} className={cn(pinned ? "fill-current" : "rotate-45")} />
            </button>
          </Tip>
        )}

        {isTauri() && (
          <div className="ms-1.5 flex h-full">
            <WinBtn label={t("Minimise")} onClick={winMinimize}>
              <Minus size={14} />
            </WinBtn>
            <WinBtn label={t("Maximise")} onClick={winToggleMax}>
              <Square size={10.5} />
            </WinBtn>
            <WinBtn label={t("Close")} danger onClick={winClose}>
              <X size={14} />
            </WinBtn>
          </div>
        )}
      </div>
    </header>
  );
}

/** The app's W, in the accent. */
export function Mark({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path
        d="M3 5.5 8 18.5 12 8.5 16 18.5 21 5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-text"
      />
    </svg>
  );
}

function WinBtn({
  children,
  onClick,
  danger,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  label: string;
}) {
  return (
    <button
      aria-label={label}
      onClick={onClick}
      className={cn(
        "flex h-full w-10.5 items-center justify-center text-ink-400 transition-colors",
        danger ? "hover:bg-[#c42b1c] hover:text-white" : "hover:bg-white/8 hover:text-white",
      )}
    >
      {children}
    </button>
  );
}
