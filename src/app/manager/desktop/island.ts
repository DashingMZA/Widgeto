import { useEffect, useMemo, useRef, useState } from "react";
import type { CaptureOptions, Settings } from "@/shared/types/settings";
import { useApp } from "@/app/manager/store";
import { configOf } from "@/shared/widgets/config";
import { ISLAND_EVT, ISLAND_LABEL, ISLAND_WINDOW, type CaptureAct, type IslandConfig } from "@/shared/island/protocol";
import { aiTarget } from "@/shared/ai/client";
import { muteMic } from "@/shared/ipc/capture";
import { isTauri } from "@/shared/lib/env";
import { resolveLang } from "@/shared/i18n/locale";
import { bindHotkey } from "./hotkeys";

/**
 * Create the island window at the top centre of the primary display. The
 * window is the size of the island's largest shape and transparent around it;
 * the native watcher makes everything but the island itself click-through.
 */
/**
 * The open under way, if any. Two calls that overlap (React runs effects
 * twice in development, settings can flip quickly) would both find no window
 * and both make one: two islands stacked on each other, only one of which
 * the native side knows by name.
 */
let opening: Promise<void> | null = null;

function openIsland(): Promise<void> {
  opening ??= openIslandNow().finally(() => {
    opening = null;
  });
  return opening;
}

async function openIslandNow() {
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  if (await WebviewWindow.getByLabel(ISLAND_LABEL)) return;

  const { primaryMonitor } = await import("@tauri-apps/api/window");
  const m = await primaryMonitor();
  const scale = m?.scaleFactor ?? 1;
  const mx = m ? m.position.x / scale : 0;
  const my = m ? m.position.y / scale : 0;
  const mw = m ? m.size.width / scale : 1920;

  const win = new WebviewWindow(ISLAND_LABEL, {
    url: "island.html",
    title: "Widgeto Island",
    x: Math.round(mx + (mw - ISLAND_WINDOW.width) / 2),
    y: Math.round(my),
    width: ISLAND_WINDOW.width,
    height: ISLAND_WINDOW.height,
    decorations: false,
    transparent: true,
    shadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focus: false,
    backgroundColor: "#00000000",
  });
  await new Promise<void>((done) => {
    void win.once("tauri://created", () => done());
    void win.once("tauri://error", () => done());
  });
}

type Placement = Pick<Settings, "islandMonitor" | "islandAlign" | "islandOffsetX">;

/**
 * Move the island's window to the chosen monitor and side. Worked out in
 * physical pixels against the target monitor's own scale, so it lands right
 * on mixed-DPI setups; Windows resizes the window itself when it crosses over.
 */
async function placeIsland(p: Placement) {
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const win = await WebviewWindow.getByLabel(ISLAND_LABEL);
  if (!win) return;
  const { availableMonitors, primaryMonitor } = await import("@tauri-apps/api/window");
  const { PhysicalPosition } = await import("@tauri-apps/api/dpi");
  const [all, primary] = await Promise.all([availableMonitors(), primaryMonitor()]);
  const m = (p.islandMonitor && all.find((x) => x.name === p.islandMonitor)) || primary || all[0];
  if (!m) return;
  const s = m.scaleFactor;
  const mw = m.size.width;
  const w = ISLAND_WINDOW.width * s;
  const off = p.islandOffsetX * s;
  const base =
    p.islandAlign === "left" ? 0 : p.islandAlign === "right" ? mw - w : (mw - w) / 2;
  const x = m.position.x + Math.min(Math.max(base + off, 0), Math.max(0, mw - w));
  await win.setPosition(new PhysicalPosition(Math.round(x), m.position.y));
}

/**
 * Where the island's weather is for. "Automatic" borrows the Weather widget's
 * city only when one was really picked there; a widget left alone would
 * otherwise lend the island its sample city, and show somebody in Tehran the
 * weather in Amsterdam.
 */
function islandWeather(
  st: Settings,
  weatherCfg: Record<string, unknown> | undefined,
): Pick<IslandConfig, "weatherPlace" | "weatherAt" | "weatherHere"> {
  const here = { weatherPlace: null, weatherAt: null, weatherHere: true };
  const from = (c: { place?: string | null; lat: number | null; lon: number | null } | null) =>
    c?.place?.trim()
      ? {
          weatherPlace: c.place.trim(),
          weatherAt: c.lat != null && c.lon != null ? { lat: c.lat, lon: c.lon } : null,
          weatherHere: false,
        }
      : null;
  if (st.islandWeatherFrom === "here") return here;
  if (st.islandWeatherFrom === "city") return from(st.islandWeatherCity) ?? here;
  const picked = typeof weatherCfg?.place === "string" && weatherCfg.place.trim() !== "";
  return (picked && from(configOf("weather", weatherCfg))) || here;
}

/** The Countdown widget's dates, whether or not the widget itself is on the desktop. */
function islandCountdown(countdownCfg: Record<string, unknown> | undefined): IslandConfig["countdown"] {
  const { nowruz, dates, island } = configOf("countdown", countdownCfg);
  return island ? { nowruz, dates } : null;
}

/** Everything the island page needs, from the manager's settings. */
function islandConfig(
  st: Settings,
  weatherCfg: Record<string, unknown> | undefined,
  focusCfg: Record<string, unknown> | undefined,
  countdownCfg: Record<string, unknown> | undefined,
): IslandConfig {
  const pomo = configOf("pomodoro", focusCfg);
  return {
    language: resolveLang(st.language),
    accent: st.accent,
    clock24h: st.clock24h,
    temperatureUnit: st.temperatureUnit,
    reduceMotion: st.reduceMotion,
    activities: st.islandActivities,
    clipboard: st.islandClipboard,
    external: st.islandExternal,
    bluetooth: st.islandBluetooth,
    hideInFullscreen: st.islandHideFullscreen,
    style: st.islandStyle,
    align: st.islandAlign,
    top: st.islandTop,
    scale: st.islandScale,
    roundness: st.islandRoundness,
    opacity: st.islandOpacity,
    // Low-memory mode turns GPU compositing off, which makes glass costly
    blur: st.islandBlur && !st.lowMemory,
    earSize: st.islandEarSize,
    openOn: st.islandOpenOn,
    openDelay: st.islandOpenDelay,
    wheelVolume: st.islandWheelVolume,
    lyrics: st.islandLyrics,
    defaultTab: st.islandDefaultTab,
    hiddenTabs: st.islandHiddenTabs,
    idle: st.islandIdle,
    glow: st.islandGlow,
    effect: st.islandEffect,
    lookWhen: st.islandLookWhen,
    ...islandWeather(st, weatherCfg),
    musicSwitch: st.islandMusicSwitch,
    focus: { focusMin: pomo.focusMin, shortMin: pomo.shortMin, longMin: pomo.longMin },
    countdown: islandCountdown(countdownCfg),
    capture: {
      shotFolder: st.shotFolder,
      videoFolder: st.videoFolder,
      voiceFolder: st.voiceFolder,
      captureHideIsland: st.captureHideIsland,
      recFps: st.recFps,
      recQuality: st.recQuality,
      recCursor: st.recCursor,
      recCountdown: st.recCountdown,
      recMic: st.recMic,
      recSystem: st.recSystem,
      voiceSystem: st.voiceSystem,
      voiceFormat: st.voiceFormat,
      recMicId: st.recMicId,
    },
    captureKeys: {
      shot: st.shotHotkey,
      record: st.recHotkey,
      voice: st.voiceHotkey,
      colour: st.colourHotkey,
      mic: st.micHotkey,
    },
    ai: st.aiEnabled
      ? {
          ...aiTarget(st),
          hotkey: st.aiHotkey,
        }
      : null,
  };
}

/** The Ask hotkey: open the island on its Ask tab, ready to type. */
export async function askIsland() {
  const { emitTo } = await import("@tauri-apps/api/event");
  const st = useApp.getState().settings;
  if (!st.island || !st.onboarded || !st.aiEnabled) return;
  await emitTo(ISLAND_LABEL, ISLAND_EVT.ask, null).catch(() => {});
}

/** The tuck hotkey: fold the island into the top edge, or bring it back. */
export async function toggleIslandTuck() {
  const { emitTo } = await import("@tauri-apps/api/event");
  const st = useApp.getState().settings;
  if (!st.island || !st.onboarded) return;
  await emitTo(ISLAND_LABEL, ISLAND_EVT.tuck, null).catch(() => {});
}

/** The copy-text hotkey: the island lets you drag a box over text on screen. */
async function copyScreenText() {
  const { emitTo } = await import("@tauri-apps/api/event");
  const st = useApp.getState().settings;
  if (!st.island || !st.onboarded) return;
  await emitTo(ISLAND_LABEL, ISLAND_EVT.ocr, null).catch(() => {});
}

/** A capture hotkey: the island takes it from there. */
async function captureAct(act: CaptureAct) {
  const { emitTo } = await import("@tauri-apps/api/event");
  const st = useApp.getState().settings;
  if (!st.island || !st.onboarded) return;
  await emitTo(ISLAND_LABEL, ISLAND_EVT.act, act).catch(() => {});
}

/**
 * Tell the island a new version is ready. The update dialog lives in the
 * manager, which is usually parked in the tray, so without this nobody would
 * hear about an update until they happened to open it.
 */
export async function announceUpdate(version: string) {
  const { emitTo } = await import("@tauri-apps/api/event");
  const st = useApp.getState().settings;
  if (!st.island || !st.onboarded) return;
  await emitTo(ISLAND_LABEL, ISLAND_EVT.update, version).catch(() => {});
}

/** (Re)bind the tuck hotkey. */
export const bindTuckHotkey = (accelerator: string) =>
  bindHotkey("tuck", accelerator, () => void toggleIslandTuck());

/** (Re)bind the copy-text hotkey. */
export const bindOcrHotkey = (accelerator: string) =>
  bindHotkey("ocr", accelerator, () => void copyScreenText());

/** (Re)bind one of the capture hotkeys. */
export const bindActHotkey = (act: CaptureAct, accelerator: string) =>
  bindHotkey(act, accelerator, () => void captureAct(act));

/** (Re)bind the microphone hotkey, which needs no island to work. */
export const bindMicHotkey = (accelerator: string) =>
  bindHotkey("mic", accelerator, () => void muteMic().catch(() => {}));

async function closeIsland() {
  // never race an open that is still on its way
  await opening?.catch(() => {});
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const w = await WebviewWindow.getByLabel(ISLAND_LABEL);
  await w?.close();
}

/**
 * Keeps the island window in step with settings: opens or closes it, places
 * it on the chosen monitor and side, and pushes it a fresh config whenever
 * something it shows changes — and again whenever it says hello, so a
 * reloaded island is never left on defaults.
 */
export function useIslandSync() {
  const settings = useApp((s) => s.settings);
  // held back until first-run setup is done, along with the widgets
  const enabled = settings.island && settings.onboarded;
  const weatherCfg = useApp((s) => s.widgets.find((w) => w.kind === "weather")?.config);
  const focusCfg = useApp((s) => s.widgets.find((w) => w.kind === "pomodoro")?.config);
  const countdownCfg = useApp((s) => s.widgets.find((w) => w.kind === "countdown")?.config);
  // a monitor plugged in or out may move the island's home
  const screens = useApp((s) => s.areas.map((a) => `${a.name}@${a.x},${a.y},${a.w}`).join("|"));

  const cfg = useMemo(
    () => islandConfig(settings, weatherCfg, focusCfg, countdownCfg),
    [settings, weatherCfg, focusCfg, countdownCfg],
  );
  // settings unrelated to the island change the object, not the payload
  const sig = JSON.stringify(cfg);

  const latest = useRef(cfg);
  latest.current = cfg;

  const { islandMonitor, islandAlign, islandOffsetX } = settings;
  // placing waits for the window to exist
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    void (enabled ? openIsland() : closeIsland())
      .then(() => alive && setOpened(enabled))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled, setOpened]);

  useEffect(() => {
    if (!isTauri() || !enabled || !opened) return;
    void placeIsland({ islandMonitor, islandAlign, islandOffsetX }).catch(() => {});
  }, [enabled, opened, islandMonitor, islandAlign, islandOffsetX, screens]);

  useEffect(() => {
    if (!isTauri() || !enabled) return;
    void import("@tauri-apps/api/event").then(({ emitTo }) =>
      emitTo(ISLAND_LABEL, ISLAND_EVT.config, latest.current).catch(() => {}),
    );
  }, [sig, enabled]);

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    let un: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(async ({ listen, emitTo }) => {
      const off = await listen(ISLAND_EVT.hello, () => {
        void emitTo(ISLAND_LABEL, ISLAND_EVT.config, latest.current).catch(() => {});
      });
      // an option switched in the island's Capture tab is the same setting
      const offOptions = await listen<Partial<CaptureOptions>>(ISLAND_EVT.options, (e) =>
        useApp.getState().update(e.payload),
      );
      const all = () => {
        off();
        offOptions();
      };
      if (alive) un = all;
      else all();
    });
    return () => {
      alive = false;
      un?.();
    };
  }, []);
}
