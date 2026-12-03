import type { Tone } from "@/app/manager/ui";
import { Camera, Cpu, Info, Keyboard, LayoutGrid, MonitorCog, Palette, PanelTop, Shapes, Sparkles, type LucideIcon } from "lucide-react";

/** Every page of the manager, in sidebar order, each with its own hue. "desktop" is home. */
export const TABS = [
  { id: "desktop", label: "Desktop", icon: LayoutGrid, tone: { hue: 255 } },
  { id: "island", label: "Dynamic Island", icon: PanelTop, tone: { hue: 295 } },
  { id: "capture", label: "Capture", icon: Camera, tone: { hue: 20 } },
  { id: "appearance", label: "Appearance", icon: Palette, tone: { hue: 355 } },
  { id: "layout", label: "Layout", icon: Shapes, tone: { hue: 60 } },
  { id: "ai", label: "AI", icon: Sparkles, tone: { hue: 185 } },
  { id: "shortcuts", label: "Shortcuts", icon: Keyboard, tone: { hue: 148 } },
  { id: "machine", label: "System info", icon: Cpu, tone: { hue: 205 } },
  { id: "system", label: "General", icon: MonitorCog, tone: { hue: 260, chroma: 0.35 } },
  { id: "about", label: "About", icon: Info, tone: { hue: 225 } },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon; tone: Tone }[];

export type TabId = (typeof TABS)[number]["id"];

export const SHORTCUTS = [
  { combo: "Ctrl+,", what: "Open settings" },
  { combo: "Ctrl+G", what: "Auto-arrange the desktop" },
  { combo: "Ctrl+D", what: "Dock everything to zones" },
  { combo: "Ctrl+L", what: "Lock / unlock every widget" },
  { combo: "Esc", what: "Back to the desktop page" },
] as const;
