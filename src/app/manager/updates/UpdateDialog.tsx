import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Download, SkipForward } from "lucide-react";
import { useApp } from "@/app/manager/store";
import { useT } from "@/app/manager/i18n";

/**
 * Mounted once in ManagerApp. Renders nothing until a background or manual
 * check finds a version newer than what's installed (see `checkForUpdates`
 * in the store) — this component is purely presentational.
 */
export default function UpdateDialog() {
  const t = useT();
  const pendingUpdate = useApp((s) => s.pendingUpdate);
  const dismiss = useApp((s) => s.dismissUpdateDialog);
  const skip = useApp((s) => s.skipUpdateVersion);
  const install = useApp((s) => s.installPendingUpdate);

  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(false);

  if (!pendingUpdate) return null;

  const runInstall = async () => {
    setError(false);
    setInstalling(true);
    try {
      await install(setProgress);
      // on success the app relaunches; nothing left to do here
    } catch {
      setInstalling(false);
      setError(true);
    }
  };

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !installing) dismiss();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-980 bg-black/60" />
        <Dialog.Popup
          className="popup fixed top-1/2 left-1/2 z-990 w-95 -translate-x-1/2 -translate-y-1/2
                     rounded-xl border border-white/10 bg-ink-850 p-5
                     shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] outline-none"
        >
          <Dialog.Title className="heading text-[14.5px]">
            {t("Widgeto {version} is available", { version: pendingUpdate.version })}
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-[12px] text-ink-500">
            {t("You’re on {version}.", { version: pendingUpdate.currentVersion })}
          </Dialog.Description>

          {pendingUpdate.body && (
            <div dir="auto" className="mt-3 max-h-32 overflow-y-auto rounded-md bg-black/22 p-2.5 text-[11.5px] leading-relaxed whitespace-pre-wrap text-ink-400">
              {pendingUpdate.body}
            </div>
          )}

          {installing ? (
            <div className="mt-4">
              <div dir="ltr" className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-ink-500">
                {progress > 0 ? t("Downloading… {n}%", { n: progress }) : t("Starting download…")}
              </p>
            </div>
          ) : (
            <>
              {error && (
                <p className="mt-3 text-[11.5px] text-[#f3a6a0]">
                  {t("Couldn’t download the update. Try again later.")}
                </p>
              )}
              <div className="mt-4 flex flex-wrap justify-end gap-1.5">
                <button className="btn btn-ghost" onClick={skip}>
                  <SkipForward size={13} /> {t("Skip this version")}
                </button>
                <button className="btn" onClick={dismiss}>
                  {t("Remind me later")}
                </button>
                <button className="btn btn-primary" onClick={runInstall}>
                  <Download size={13} /> {t("Download & Install")}
                </button>
              </div>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
