import { isTauri } from "@/shared/lib/env";

/**
 * Parked in the tray the manager's page is hidden, and Chromium puts off
 * loading any media in a hidden page until the page has been seen, or has
 * played something before. Started with Windows, Widgeto has done neither, so
 * the first station or song would wait for the manager to be opened.
 *
 * So while something is loading that Chromium would hold back, the page is
 * woken: its window stays where it is, out of sight. Once anything has played
 * that is never needed again.
 */
let played = false;
const loading = new Set<HTMLMediaElement>();

function need(el: HTMLMediaElement, on: boolean) {
  const was = loading.size > 0;
  if (on) loading.add(el);
  else loading.delete(el);
  const is = loading.size > 0;
  if (was === is || !isTauri()) return;
  void import("@tauri-apps/api/core").then(({ invoke }) => invoke("manager_awake", { on: is }));
}

/** Call once for each audio element, before it is given anything to load. */
export function allowFirstPlay(el: HTMLMediaElement) {
  el.addEventListener("loadstart", () => {
    if (!played && document.hidden) need(el, true);
  });
  el.addEventListener("playing", () => {
    played = true;
    for (const other of [...loading]) need(other, false);
  });
  // loaded only to be ready; it is not being played yet
  el.addEventListener("canplay", () => el.paused && need(el, false));
  for (const over of ["error", "emptied"]) el.addEventListener(over, () => need(el, false));
}
