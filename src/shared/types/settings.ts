import type { ArrangeMode } from "./geometry";
import type { AiCli, AiProvider } from "@/shared/ai/client";
import type { RecQuality, VoiceFormat } from "@/shared/ipc/capture";
import type { LangSetting } from "@/shared/i18n/locale";

export type PowerSaver = "off" | "onBattery" | "always";

/** A floating pill below the top edge, or a notch hanging from it. */
export type IslandStyle = "pill" | "notch";
/** Which side of the screen the island hugs. */
export type IslandAlign = "left" | "center" | "right";
/** The island's open panels. */
export type IslandTab = "media" | "radio" | "focus" | "capture" | "mixer" | "system" | "today" | "ask";
/** What the resting pill shows beside the clock; "auto" picks whatever is most useful. */
export type IslandIdle = "auto" | "weather" | "battery" | "date" | "none";
/** A light along the resting island's bottom edge, in the accent colour. */
export type IslandGlow = "off" | "line" | "breathe" | "sweep" | "aurora";
/** A little scene along the resting island's bottom. */
export type IslandEffect = "none" | "snow" | "rain" | "ocean" | "embers" | "fireflies";
/** When the glow and the scene show: only at rest, during activities too, or always (open as well). */
export type IslandLookWhen = "rest" | "activities" | "always";

/** How screenshots and recordings are made. */
export interface CaptureOptions {
  /** where each kind is saved; empty is the usual folder */
  shotFolder: string;
  videoFolder: string;
  voiceFolder: string;
  /** leave the island out of screenshots and recordings */
  captureHideIsland: boolean;
  recFps: 30 | 60;
  recQuality: RecQuality;
  /** record the pointer */
  recCursor: boolean;
  /** count down from three first */
  recCountdown: boolean;
  /** record the microphone along with the screen */
  recMic: boolean;
  /** ...and what the PC is playing */
  recSystem: boolean;
  /** record what the PC is playing along with the voice */
  voiceSystem: boolean;
  voiceFormat: VoiceFormat;
  /** the microphone to record; null follows Windows */
  recMicId: string | null;
}

export interface Settings extends CaptureOptions {
  accent: string;
  widgetAlpha: number;
  /** frosted glass behind translucent tiles; the OS sets its strength */
  blur: boolean;
  radius: number;
  gap: number;
  margin: number;
  gridSize: number;
  snapToGrid: boolean;
  autoDock: boolean;
  dockThreshold: number;
  alignGuides: boolean;
  autoArrange: boolean;
  arrangeMode: ArrangeMode;
  lockAll: boolean;
  /** where widget windows sit in the z-order of the desktop */
  layer: "desktop" | "normal" | "top";
  managerAlwaysOnTop: boolean;
  /** register with the OS to start at login */
  launchAtLogin: boolean;
  /** come up as a tray icon rather than opening the manager */
  startInTray: boolean;
  /** apps, sites or files opened one after another when Windows starts us at login */
  startupApps: { name: string; url: string }[];
  /** pause between one startup app and the next, in seconds */
  startupAppsGap: number;
  /** global shortcut that opens quick capture; empty disables it */
  captureHotkey: string;
  reduceMotion: boolean;
  /** slow every poll down, always or only when unplugged */
  powerSaver: PowerSaver;
  /**
   * Trades looks for footprint: drops the backdrop blur, stretches every poll
   * and asks WebView2 for its low-end device profile. The native half only
   * takes effect on the next launch.
   */
  lowMemory: boolean;
  /** the Dynamic Island at the top of the primary display */
  island: boolean;
  /** brief island pop-outs for track changes, charging, timers and notes */
  islandActivities: boolean;
  /** an island pop-out whenever something is copied */
  islandClipboard: boolean;
  /** tuck the island away while a full-screen app is in front */
  islandHideFullscreen: boolean;
  /** the island's outline: a floating pill, or a notch attached to the top edge */
  islandStyle: IslandStyle;
  /** the monitor it shows on, by name; null follows the primary display */
  islandMonitor: string | null;
  islandAlign: IslandAlign;
  /** nudge sideways from the chosen side, in logical pixels */
  islandOffsetX: number;
  /** gap between the top of the screen and the pill (the notch always touches it) */
  islandTop: number;
  /** overall size, 1 = as designed */
  islandScale: number;
  /** 0 = square-ish corners, 1 = fully rounded */
  islandRoundness: number;
  /** how solid the black is, 0.5..1 */
  islandOpacity: number;
  /** frosted glass behind the island when it is not fully opaque */
  islandBlur: boolean;
  /** how far the notch's top corners flare, as a share of its bottom radius */
  islandEarSize: number;
  /** open the island when the pointer rests on it, or only on a click */
  islandOpenOn: "hover" | "click";
  /** how long the pointer rests before it opens, in ms */
  islandOpenDelay: number;
  /** scroll over the island to change the volume */
  islandWheelVolume: boolean;
  /** look up lyrics for what is playing and show them in the island */
  islandLyrics: boolean;
  /** the tab it opens on; "auto" follows what is going on */
  islandDefaultTab: "auto" | IslandTab;
  /** tabs switched off (Ask follows `aiEnabled` instead) */
  islandHiddenTabs: IslandTab[];
  islandIdle: IslandIdle;
  /** a glow along the bottom edge while the island rests */
  islandGlow: IslandGlow;
  /** a scene along the bottom while the island rests */
  islandEffect: IslandEffect;
  /** when the glow and the scene show */
  islandLookWhen: IslandLookWhen;
  /** global shortcut that tucks the island into the top edge and back; empty disables it */
  islandTuckHotkey: string;
  /** global shortcut that copies text from an area of the screen; empty disables it */
  islandOcrHotkey: string;
  /** global shortcuts for captures; empty disables one */
  shotHotkey: string;
  recHotkey: string;
  voiceHotkey: string;
  colourHotkey: string;
  /** global shortcut that mutes every microphone and back; empty disables it */
  micHotkey: string;
  /** the Ask tab in the island */
  aiEnabled: boolean;
  aiProvider: AiProvider;
  /** the model picked for each provider, so switching back keeps it */
  aiModels: Record<AiProvider, string>;
  /** the command-line apps chosen by hand; empty finds them */
  aiCliPaths: Record<AiCli, string>;
  /** endpoints for the OpenAI-compatible providers */
  aiBaseUrls: { openai: string; local: string };
  /** global shortcut that opens the island's Ask tab; empty disables it */
  aiHotkey: string;
  /** UI language; "system" follows the OS display language */
  language: LangSetting;
  clock24h: boolean;
  temperatureUnit: "C" | "F";
  /** check GitHub Releases for a newer version shortly after startup */
  autoUpdateEnabled: boolean;
  /** version the user chose to skip; suppresses the background prompt for it */
  skippedUpdateVersion: string | null;
  /**
   * The first-run setup has been finished or skipped. Until it is, nothing is
   * put on the desktop: no widget windows and no island.
   */
  onboarded: boolean;
}
