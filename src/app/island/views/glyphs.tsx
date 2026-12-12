import {
  AlarmClock, AudioLines, BatteryCharging, Bell, BellRing, Bluetooth, CircleCheck, CircleX, Gamepad2, Headphones, Keyboard, LoaderCircle, Mouse, Smartphone, Speaker, BatteryLow, BatteryMedium, CaseUpper, Cloud, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow,
  Cake, CalendarHeart, CloudSun, Moon, ClipboardCheck, Coffee, Download, Image, Mic, MicOff, Pipette, PlugZap, ScanText, Sprout, StickyNote, Sun, Timer,
  Video, Volume1, Volume2, VolumeX,
} from "lucide-react";
import type { Volume, Weather } from "@/shared/ipc/commands";
import type { ActivityIcon } from "../data/useActivities";

/** The sky as a glyph: the moon in place of the sun after dark. */
export function WeatherGlyph({ icon, size, night, className }: { icon: Weather["icon"]; size: number; night?: boolean; className?: string }) {
  const I =
    night && icon === "sun"
      ? Moon
      : night && icon === "part"
        ? CloudMoon
        : ({ sun: Sun, part: CloudSun, cloud: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, storm: CloudLightning }[icon] ?? Cloud);
  const tone =
    night && (icon === "sun" || icon === "part")
      ? "#c7d2fe"
      : icon === "sun"
        ? "#fcd34d"
        : icon === "part"
          ? "#fde68a"
          : icon === "storm"
            ? "#fde047"
            : icon === "rain"
              ? "#93c5fd"
              : "#cbd5e1";
  return <I size={size} className={className} style={{ color: tone }} />;
}

export function VolumeGlyph({ v, size, className }: { v: Volume | undefined; size: number; className?: string }) {
  const I = !v || v.muted || v.level === 0 ? VolumeX : v.level < 0.5 ? Volume1 : Volume2;
  return <I size={size} className={className} />;
}

export function ActivityGlyph({ icon, size }: { icon: ActivityIcon; size: number }) {
  switch (icon) {
    case "charging":
      return <BatteryCharging size={size} />;
    case "unplugged":
      return <PlugZap size={size} />;
    case "battery":
      return <BatteryLow size={size} />;
    case "focus":
      return <Timer size={size} />;
    case "break":
      return <Coffee size={size} />;
    case "note":
      return <StickyNote size={size} />;
    case "mic":
      return <Mic size={size} />;
    case "camera":
      return <Video size={size} />;
    case "caps":
      return <CaseUpper size={size} />;
    case "update":
      return <Download size={size} />;
    case "copy":
      return <ClipboardCheck size={size} />;
    case "text":
      return <ScanText size={size} />;
    case "shot":
      return <Image size={size} />;
    case "video":
      return <Video size={size} />;
    case "voice":
      return <AudioLines size={size} />;
    case "colour":
      return <Pipette size={size} />;
    case "micoff":
      return <MicOff size={size} />;
    case "info":
      return <Bell size={size} />;
    case "running":
      return <LoaderCircle size={size} className="island-spin" />;
    case "done":
      return <CircleCheck size={size} />;
    case "failed":
      return <CircleX size={size} />;
    case "headphones":
      return <Headphones size={size} />;
    case "speaker":
      return <Speaker size={size} />;
    case "keyboard":
      return <Keyboard size={size} />;
    case "mouse":
      return <Mouse size={size} />;
    case "gamepad":
      return <Gamepad2 size={size} />;
    case "phone":
      return <Smartphone size={size} />;
    case "bluetooth":
      return <Bluetooth size={size} />;
    case "reminder":
      return <BellRing size={size} />;
    case "alarm":
      return <AlarmClock size={size} />;
    case "nowruz":
      return <Sprout size={size} />;
    case "birthday":
      return <Cake size={size} />;
    case "date":
      return <CalendarHeart size={size} />;
    default:
      return <BatteryMedium size={size} />;
  }
}

/** The two privacy dots: green for the camera, orange for the microphone. */
export const CAMERA_TONE = "#4ade80";
export const MIC_TONE = "#fb923c";
