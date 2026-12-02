import { useEffect } from "react";
import { isTauri } from "@/shared/lib/env";
import { setStartupApps } from "@/shared/ipc/commands";
import { useApp } from "@/app/manager/store";

/**
 * Login-launch and tray-start. The autostart registration lives with the OS,
 * so it is read back rather than trusted from our own settings — the user may
 * have revoked it in Task Manager since.
 */
export async function isAutostartEnabled(): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    const { isEnabled } = await import("@tauri-apps/plugin-autostart");
    return await isEnabled();
  } catch {
    return false;
  }
}

export async function setAutostart(on: boolean): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    const { enable, disable } = await import("@tauri-apps/plugin-autostart");
    if (on) await enable();
    else await disable();
    return await isAutostartEnabled();
  } catch {
    return false;
  }
}

/**
 * Two preferences the Rust side needs before the UI has booted: whether to
 * hide the window, and whether to hand WebView2 its low-end device profile.
 * Browser flags are read once when the webview environment is created, which
 * happens before any window exists — so both are mirrored into a small file
 * next to the app config rather than read back out of localStorage.
 */
export function useStartupPrefsSync() {
  const startInTray = useApp((s) => s.settings.startInTray);
  const lowMemory = useApp((s) => s.settings.lowMemory);
  useEffect(() => {
    if (!isTauri()) return;
    void (async () => {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("set_startup_prefs", { startInTray, lowMemory });
      } catch {
        /* non-fatal: the app simply opens its window at login */
      }
    })();
  }, [startInTray, lowMemory]);
}

/**
 * Keeps the startup apps mirrored on disk. The login launch opens them from
 * Rust before any webview has loaded, so it cannot read them out of the store.
 * Written once on boot too, so a list saved before this existed still runs.
 */
export function useStartupAppsSync() {
  const apps = useApp((s) => s.settings.startupApps);
  const gap = useApp((s) => s.settings.startupAppsGap);
  useEffect(() => {
    if (!isTauri()) return;
    void setStartupApps(apps, gap).catch(() => {});
  }, [apps, gap]);
}
