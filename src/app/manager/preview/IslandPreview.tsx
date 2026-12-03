import { useEffect, useRef, useState } from "react";
import {
  BatteryMedium, CalendarDays, Camera, CloudSun, Gauge, Music, Pause, Radio, SkipBack, SkipForward, SlidersVertical,
  Sparkles, Timer,
} from "lucide-react";
import { useApp } from "@/app/manager/store";
import { digits, useT } from "@/app/manager/i18n";
import { fmtDate } from "@/shared/i18n/format";
import { ISLAND_SIDE_PAD, ISLAND_WINDOW } from "@/shared/island/protocol";
import type { IslandIdle, IslandTab, Settings } from "@/shared/types/settings";
import { IslandMock } from "./IslandMock";

/** Drawn larger than life: at a true screen's scale the island would be a speck. */
const ZOOM = 0.92;

const REST = { w: 176, h: 34, r: 17 };
const OPEN = { w: 400, h: 120, r: 32 };

export const ISLAND_TAB_ICON = {
  media: Music,
  radio: Radio,
  focus: Timer,
  capture: Camera,
  mixer: SlidersVertical,
  system: Gauge,
  today: CalendarDays,
  ask: Sparkles,
} as const satisfies Record<IslandTab, typeof Music>;

const ORDER = Object.keys(ISLAND_TAB_ICON) as IslandTab[];

/** Where across its monitor the island's centre sits, 0 – 1, as `placeIsland` puts it. */
function centreOf(s: Settings, screen: number) {
  const win = ISLAND_WINDOW.width;
  const base = s.islandAlign === "left" ? 0 : s.islandAlign === "right" ? screen - win : (screen - win) / 2;
  const x = Math.min(Math.max(base + s.islandOffsetX, 0), Math.max(0, screen - win));
  const half = (REST.w / 2 + ISLAND_SIDE_PAD) * s.islandScale;
  const at = s.islandAlign === "left" ? half : s.islandAlign === "right" ? win - half : win / 2;
  return (x + at) / screen;
}

/** What the resting island says: the time, and the fact it was asked to show. */
export function IdleFace({ show, h24, unit }: { show: IslandIdle; h24: boolean; unit: "C" | "F" }) {
  const t = useT();
  const right =
    show === "none" ? null : show === "battery" ? (
      <span className="flex items-center gap-1">
        <BatteryMedium size={14} />
        {digits("64%")}
      </span>
    ) : show === "date" ? (
      <span className="opacity-70">{fmtDate(new Date(), { weekday: "short", day: "numeric" })}</span>
    ) : (
      <span className="flex items-center gap-1">
        <CloudSun size={14} />
        {digits(unit === "C" ? 22 : 72)}°
      </span>
    );
  return (
    <span
      className={`flex h-full items-center px-4 text-[12px] font-semibold text-white/80 tabular-nums ${right ? "justify-between" : "justify-center"}`}
    >
      <span className="text-[13px] tracking-tight text-white">
        {h24 ? digits("21:41") : `${digits("9:41")} ${t("PM")}`}
      </span>
      {right}
    </span>
  );
}

/**
 * The top of a screen with the island on it, following every look and position
 * setting as it changes — and opening the way it was told to open.
 */
export function IslandPreview() {
  const t = useT();
  const s = useApp((st) => st.settings);
  const areas = useApp((st) => st.areas);
  const screen = (areas.find((a) => a.name === s.islandMonitor) ?? areas[0])?.w ?? 1920;

  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const enter = () => {
    clearTimeout(timer.current);
    if (s.islandOpenOn === "hover") timer.current = setTimeout(() => setOpen(true), s.islandOpenDelay);
  };
  const leave = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), 120);
  };

  const notch = s.islandStyle === "notch";
  const scale = ZOOM * s.islandScale;
  const shape = open ? OPEN : REST;
  const half = (shape.w * scale) / 2 + 24;
  const tabs = ORDER.filter((id) => (id === "ask" ? s.aiEnabled : !s.islandHiddenTabs.includes(id)));
  const tab = s.islandDefaultTab !== "auto" && tabs.includes(s.islandDefaultTab) ? s.islandDefaultTab : tabs[0];

  return (
    <div className="stage h-35" role="img" aria-label={t("Preview")}>
      {s.island ? (
        <div
          className="absolute inset-0 transition-opacity"
          dir="ltr"
        >
          <div
            className="absolute cursor-default transition-[left,top] duration-200 ease-out-expo"
            style={{
              top: notch ? 0 : s.islandTop * ZOOM,
              left: `clamp(${half}px, ${centreOf(s, screen) * 100}%, calc(100% - ${half}px))`,
            }}
            onMouseEnter={enter}
            onMouseLeave={leave}
            onClick={() => setOpen(true)}
          >
            <IslandMock
              shape={s.islandStyle}
              {...shape}
              scale={scale}
              roundness={s.islandRoundness}
              opacity={s.islandOpacity}
              earSize={s.islandEarSize}
              glow={open && s.islandLookWhen !== "always" ? "off" : s.islandGlow}
              effect={open && s.islandLookWhen !== "always" ? "none" : s.islandEffect}
              blur={s.islandBlur && !s.lowMemory}
              className="-translate-x-1/2 transition-[width,height] duration-300 ease-out-expo"
            >
              {open ? (
                <OpenFace tabs={tabs} tab={tab} />
              ) : (
                <IdleFace show={s.islandIdle} h24={s.clock24h} unit={s.temperatureUnit} />
              )}
            </IslandMock>
          </div>
        </div>
      ) : (
        <div className="grid h-full place-items-center text-[12px] text-ink-300">{t("The island is off.")}</div>
      )}
      {s.island && (
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-2.5 text-center text-[11px] text-white/55 transition-opacity ${open ? "opacity-0" : ""}`}
        >
          {s.islandOpenOn === "hover" ? t("Hover the island to see it open") : t("Click the island to see it open")}
        </div>
      )}
    </div>
  );
}

function OpenFace({ tabs, tab }: { tabs: IslandTab[]; tab: IslandTab | undefined }) {
  const TabIcon = ISLAND_TAB_ICON[tab ?? "media"];
  return (
    <span className="page-in flex h-full flex-col px-4 pt-3 pb-4 text-white">
      <span className="flex items-center gap-0.5">
        {tabs.map((id) => {
          const I = ISLAND_TAB_ICON[id];
          return (
            <span
              key={id}
              className={`grid h-6 w-8 place-items-center rounded-full ${id === tab ? "bg-white/15" : "opacity-45"}`}
            >
              <I size={13} />
            </span>
          );
        })}
      </span>
      <span className="mt-auto flex items-center gap-3">
        <span className="grid size-13 place-items-center rounded-xl bg-white/12">
          <TabIcon size={20} style={{ color: "var(--accent)" }} />
        </span>
        <span className="flex-1">
          <span className="block h-2 w-32 rounded-full bg-white/85" />
          <span className="mt-2 block h-1.5 w-20 rounded-full bg-white/35" />
          <span className="mt-3 block h-1 w-full rounded-full bg-white/15">
            <span className="block h-full w-2/5 rounded-full bg-(--accent)" />
          </span>
        </span>
        {(tab === "media" || tab === "radio") && (
          <span className="flex items-center gap-2.5">
            <SkipBack size={14} className="fill-current" />
            <Pause size={18} className="fill-current" />
            <SkipForward size={14} className="fill-current" />
          </span>
        )}
      </span>
    </span>
  );
}
