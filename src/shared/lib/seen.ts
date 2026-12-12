import { isTauri } from "./env";

/**
 * Whether anybody can see this window.
 *
 * Two things say no: Chromium hiding the page, and the app itself, which
 * watches for windows that cover this one completely (see covered.rs) —
 * something Chromium does not notice for these windows. Covered, the page
 * rests: `data-covered` on the root holds every CSS animation where it is, and
 * whatever asks `isSeen` can stop counting and polling. The last frame stays
 * on screen, so it is there the moment the window on top moves away.
 */
let covered = false;
const listeners = new Set<() => void>();

const ATTR = "data-covered";
const EVENT = "window:covered";

export const isSeen = () => !covered && (typeof document === "undefined" || document.visibilityState !== "hidden");

export function onSeen(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const tell = () => listeners.forEach((fn) => fn());

function set(next: boolean) {
  if (next === covered) return;
  covered = next;
  document.documentElement.toggleAttribute(ATTR, next);
  tell();
}

/** Start listening. Called once, as the window comes up. */
export async function watchSeen() {
  document.addEventListener("visibilitychange", tell);
  if (!isTauri()) return;
  const [{ getCurrentWebviewWindow }, { invoke }] = await Promise.all([
    import("@tauri-apps/api/webviewWindow"),
    import("@tauri-apps/api/core"),
  ]);
  await getCurrentWebviewWindow().listen<boolean>(EVENT, (e) => set(e.payload));
  // it may have been said before there was anybody here to hear it
  set(await invoke<boolean>("window_covered"));
}
