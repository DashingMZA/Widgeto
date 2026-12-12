import {
  ArrowDown, ArrowLeftRight, ArrowUp, ArrowUpRight, BatteryCharging, BatteryMedium, CalendarDays, ChevronsUp, Cpu, Gauge, LayoutGrid, MemoryStick,
  Music, Pause, Pin, Play, Radio, RotateCcw, ScanText, SlidersVertical,
  Sparkles, SquareDashedMousePointer, Timer, ToggleRight, Wrench, X,
} from "lucide-react";
import type { Reminder } from "@/shared/widgets/inbox";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { BatteryStats, NetStats, SystemStats, Weather } from "@/shared/ipc/commands";
import type { Privacy } from "@/shared/island/protocol";
import { appLabel, bytesPerSec, clock, mmss } from "../lib/format";
import type { Track } from "../data/useMedia";
import type { IslandLyrics } from "../data/useLyrics";
import type { Focus, FocusMode } from "../data/useFocus";
import type { Timers } from "../data/useTimers";
import { StopwatchView, TimersView } from "./TimersPanel";
import type { VolumeCtl } from "../data/useVolume";
import type { AskState } from "../data/useAsk";
import type { AiTarget } from "@/shared/ai/client";
import type { IslandTab } from "@/shared/types/settings";
import { openManagerSettings } from "@/shared/ai/client";
import type { CapturePanelProps } from "./CapturePanel";
import type { WorkbenchPanelProps } from "./WorkbenchPanel";
import { AskPanel } from "./AskPanel";
import { RadioPanel } from "./RadioPanel";
import type { RadioRemote } from "../data/useIslandRadio";
import type { PlayerRemote } from "../data/useIslandPlayer";
import type { MusicTab } from "../data/useMusicTab";
import { loadMusicList, loadSoundPanel, MusicPanel } from "./MusicTab";
import type { IslandMusicSwitch } from "@/shared/types/settings";
import { Bar, Ring } from "./parts";
import { CAMERA_TONE, MIC_TONE } from "./glyphs";
import { fmtDate } from "@/shared/i18n/format";
import { getLang, isRtl } from "@/shared/i18n/locale";
import type { Sky } from "@/shared/weather/sky";
import { TodayPanel, type WeatherStatus } from "./TodayPanel";
import type { Upcoming } from "@/shared/countdown/next";
import { digits, useT } from "../i18n";

// opened now and then, so they are not part of the island's own start-up;
// fetched once it has settled (see preloadPanels), so the first open of
// either tab does not wait on the download and pop in late
const loadCapture = () => import("./CapturePanel");
const loadMixer = () => import("./MixerPanel");
const loadToggles = () => import("./TogglesPanel");
const loadWorkbench = () => import("./WorkbenchPanel");
const CapturePanel = lazy(loadCapture);
const MixerPanel = lazy(loadMixer);
const TogglesPanel = lazy(() => loadToggles().then((m) => ({ default: m.TogglesPanel })));
const WorkbenchPanel = lazy(() => loadWorkbench().then((m) => ({ default: m.WorkbenchPanel })));

/** Fetch the panels that load on demand ahead of time; safe to call more than once. */
export function preloadPanels() {
  void loadCapture().catch(() => {});
  void loadMixer().catch(() => {});
  void loadToggles().catch(() => {});
  void loadWorkbench().catch(() => {});
  void loadMusicList().catch(() => {});
  void loadSoundPanel().catch(() => {});
}

export type Tab = IslandTab;

const TABS = [
  { id: "media", icon: Music, label: "Music" },
  { id: "radio", icon: Radio, label: "Radio" },
  { id: "focus", icon: Timer, label: "Focus" },
  { id: "capture", icon: SquareDashedMousePointer, label: "Capture" },
  { id: "mixer", icon: SlidersVertical, label: "Mixer" },
  { id: "toggles", icon: ToggleRight, label: "Toggles" },
  { id: "workbench", icon: Wrench, label: "Workbench" },
  { id: "system", icon: Gauge, label: "System" },
  { id: "today", icon: CalendarDays, label: "Today" },
  { id: "ask", icon: Sparkles, label: "Ask AI" },
] as const satisfies readonly { id: Tab; icon: typeof Music; label: string }[];

/** Every tab, in the order the strip shows them. */
export const TAB_ORDER: Tab[] = TABS.map((x) => x.id);

/**
 * The strip shows every tab up to this many. Past it the strip would crowd the
 * header, so it keeps the tabs you pinned (the first few until you pin any),
 * the tab you are on if it is not one of them, and a button that lays all of
 * them out with their names.
 */
const STRIP_MAX = 7;
const STRIP_KEEP = 5;
/** As many as the header has room for beside the menu button and the clock. */
const PIN_MAX = 8;
/** The tabs pinned to the header, remembered across restarts. */
const PINS_KEY = "widgeto.island.headerTabs";

function readPins(): Tab[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(PINS_KEY) ?? "null");
    return Array.isArray(v) ? v.filter((x): x is Tab => TAB_ORDER.includes(x)) : null;
  } catch {
    return null;
  }
}

function usePins() {
  const [pins, setPins] = useState<Tab[] | null>(readPins);
  const save = (next: Tab[]) => {
    setPins(next);
    try {
      localStorage.setItem(PINS_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: it just won't be remembered */
    }
  };
  return [pins, save] as const;
}
/** One tab's place along the strip: its width and the gap after it. */
const STRIP_STEP = 36;

/** How tall the open island is with every tab laid out: the header, and the rows of tiles (see .island-tab-menu). */
export function tabMenuHeight(count: number) {
  const rows = Math.ceil(count / 5);
  // padding above, header, gap, the line about pinning, the rows with 6px between them, padding below
  return 12 + 28 + 12 + 22 + rows * 54 + (rows - 1) * 6 + 16;
}

export interface ExpandedProps {
  tab: Tab;
  /** the tabs switched on */
  tabs: Tab[];
  setTab: (t: Tab) => void;
  /** every tab is laid out in place of the panel, so the island takes that size */
  onMenu: (open: boolean) => void;
  now: number;
  h24: boolean;
  track: Track;
  lyrics: IslandLyrics;
  /** the words for the own player's song */
  ownLyrics: IslandLyrics;
  /** how the Music tab's sound settings open */
  musicSwitch: IslandMusicSwitch;
  /** scrolling over the Music tab's card turns the volume */
  wheelVolume: boolean;
  /** reduced motion */
  calm: boolean;
  radio: RadioRemote;
  /** Widgeto's own music player */
  player: PlayerRemote;
  /** the Music tab's card and list */
  music: MusicTab;
  focus: Focus;
  /** countdowns and the stopwatch, beside the focus timer */
  timers: Timers;
  battery: BatteryStats | undefined;
  system: SystemStats | undefined;
  net: NetStats | undefined;
  weather: Weather | undefined;
  weatherStatus: WeatherStatus;
  /** where the sun is at the weather's place */
  sky: Sky;
  /** Today's days ahead, opened under its sky card */
  todayMore: boolean;
  onTodayMore: (more: boolean) => void;
  temp: (c: number) => string;
  volume: VolumeCtl;
  privacy: Privacy;
  capture: CapturePanelProps;
  workbench: WorkbenchPanelProps;
  /** null while Ask AI is off, which also hides its tab */
  ai: AiTarget | null;
  ask: AskState;
  askSignal: number;
  onAskFocus: (focused: boolean) => void;
  onClose: () => void;
  /** drag a box over text on the screen to copy it */
  onReadScreen: () => void;
  /** shrink the island into a handle on the top edge */
  onTuck: () => void;
  /** reminders still to come, soonest first */
  reminders: Reminder[];
  onCancelReminder: (id: string) => void;
  /** what is being counted down to, soonest first */
  countdowns: Upcoming[];
}

export function Expanded(p: ExpandedProps) {
  const t = useT();
  const d = new Date(p.now);
  const tabs = TABS.filter((x) => p.tabs.includes(x.id) && (x.id !== "ask" || p.ai));
  const many = tabs.length > STRIP_MAX;
  const [pins, setPins] = usePins();
  const pinned = pins ? tabs.filter((x) => pins.includes(x.id)) : [];
  const kept = !many ? tabs : pinned.length ? pinned : tabs.slice(0, STRIP_KEEP);
  // a long strip leaves no room for the date; Today has it
  const crowded = kept.length + (many ? 1 : 0) > 6;
  const isPinned = (id: Tab) => kept.some((x) => x.id === id);
  const togglePin = (id: Tab) => {
    const now = kept.map((x) => x.id);
    const on = now.includes(id);
    // always one in the header, and never more than it has room for
    if (on ? now.length <= 1 : now.length >= PIN_MAX) return;
    setPins(TAB_ORDER.filter((x) => (x === id ? !on : now.includes(x))));
  };
  const spill = many && !kept.some((x) => x.id === p.tab) ? tabs.find((x) => x.id === p.tab) : undefined;
  const strip = spill ? [...kept, spill] : kept;
  const i = strip.findIndex((x) => x.id === p.tab);
  // all the tabs, with their names, in place of the panel
  const [menu, setMenu] = useState(false);
  const [menuFor, setMenuFor] = useState(p.tab);
  if (menuFor !== p.tab) {
    setMenuFor(p.tab);
    setMenu(false);
  }
  const { onMenu } = p;
  // before paint, so the grid is never shown at the size of the panel it replaced
  useLayoutEffect(() => {
    if (!menu) return;
    onMenu(true);
    return () => onMenu(false);
  }, [menu, onMenu]);
  const files = p.workbench.bench.files.length;
  // the strip runs the other way in Persian, and so must the thumb under it
  const dir = isRtl(getLang()) ? -1 : 1;
  // The panel it opens on arrives with the island itself, which already fades
  // and sharpens in; a second blur inside that one would only double the work
  // of the opening frames. Panels switched to afterwards slide in on their own.
  const [openedOn] = useState(p.tab);
  const [switched, setSwitched] = useState(false);
  if (!switched && p.tab !== openedOn) setSwitched(true);
  // scrolling over the tab strip walks along it, one tab a notch
  // the Music tab, clicked again, switches between Now playing and your own player
  const switchByTab = p.musicSwitch !== "button";
  const otherName =
    p.music.other === "own" ? t("Your music") : appLabel(p.track.media?.app ?? null) || t("Now playing");
  const onTabWheel = useWheelSteps((step) => {
    const at = tabs.findIndex((x) => x.id === p.tab);
    const next = tabs[Math.min(tabs.length - 1, Math.max(0, at + step))];
    if (next && next.id !== p.tab) p.setTab(next.id);
  });
  return (
    <div className="flex h-full flex-col px-4 pt-3 pb-4">
      <header className="flex h-7 shrink-0 items-center justify-between">
        <nav className="relative flex gap-1" role="tablist" onWheel={onTabWheel}>
          <span
            className={`island-tab-thumb ${menu ? "is-away" : ""}`}
            style={{ transform: `translateX(${dir * (menu ? strip.length : i) * STRIP_STEP}px)` }}
          />
          {strip.map(({ id, icon: I, label }) => {
            const here = p.tab === id && !menu;
            const music = id === "media" && switchByTab;
            // somewhere to go on a second click: the other player, or back from the sound settings
            const sound = music && p.music.soundOpen;
            const more = music && (sound || !!p.music.other);
            return (
            <button
              key={id}
              role="tab"
              aria-selected={p.tab === id}
              title={
                sound && here
                  ? t("Back to the player")
                  : more && here
                    ? t("Music · click again for {name}", { name: otherName })
                    : t(label)
              }
              onClick={() => {
                setMenu(false);
                if (music && here) p.music.tabAgain();
                else p.setTab(id);
              }}
              className={`island-tab ${here ? "is-on" : ""} ${id === spill?.id ? "is-spill" : ""} ${more ? "has-more" : ""}`}
            >
              <I size={14} />
              {/* how many files are on the workbench */}
              {id === "workbench" && files > 0 && (
                <span key={files} className="island-tab-badge">
                  {digits(files)}
                </span>
              )}
            </button>
            );
          })}
          {/* beside the buttons rather than in one: a button may not hold another */}
          {switchByTab && p.tab === "media" && !menu && i >= 0 && (
            <SwitchHint music={p.music} name={otherName} at={i * STRIP_STEP} />
          )}
          {many && (
            <button
              type="button"
              title={t("All tabs")}
              aria-label={t("All tabs")}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
              className={`island-tab ${menu ? "is-on" : ""}`}
            >
              <LayoutGrid size={14} />
              {/* the workbench's files, when it is one of the tabs folded in here */}
              {!menu && files > 0 && !strip.some((x) => x.id === "workbench") && tabs.some((x) => x.id === "workbench") && (
                <span key={files} className="island-tab-badge">
                  {digits(files)}
                </span>
              )}
            </button>
          )}
        </nav>
        <span className="flex items-center text-[11.5px] font-semibold text-white/45">
          <PrivacyChip privacy={p.privacy} short={crowded} />
          {!crowded && (
            <>
              {fmtDate(d, { weekday: "short", day: "numeric", month: "short" })}
              <span className="mx-1.5 text-white/20">·</span>
            </>
          )}
          <span className="tabular-nums text-white/80">{clock(d, p.h24)}</span>
          <button
            type="button"
            title={t("Copy text from the screen")}
            aria-label={t("Copy text from the screen")}
            onClick={(e) => {
              e.stopPropagation();
              p.onReadScreen();
            }}
            className="island-tuck-btn island-read-btn"
          >
            <ScanText size={13} />
          </button>
          <button
            type="button"
            title={t("Tuck away (right-click the island works too)")}
            aria-label={t("Tuck the island into the top edge")}
            onClick={(e) => {
              e.stopPropagation();
              p.onTuck();
            }}
            className="island-tuck-btn"
          >
            <ChevronsUp size={14} />
          </button>
        </span>
      </header>

      {menu && (
        <div className="island-panel island-tab-menu min-h-0 flex-1 pt-3" role="menu" onKeyDown={(e) => e.key === "Escape" && setMenu(false)}>
          <div className="island-tab-menu-note">
            <Pin size={10} /> {t("Pin the tabs you use most to keep them in the header")}
          </div>
          {tabs.map(({ id, icon: I, label }) => {
            const on = isPinned(id);
            const full = !on && kept.length >= PIN_MAX;
            return (
              <div key={id} className="island-tab-cell relative min-w-0">
                <button
                  role="menuitem"
                  className={`island-tab-tile h-full w-full ${p.tab === id ? "is-on" : ""}`}
                  onClick={() => {
                    setMenu(false);
                    p.setTab(id);
                  }}
                >
                  <I size={16} />
                  <span className="truncate">{t(label)}</span>
                  {id === "workbench" && files > 0 && <span className="island-tab-badge">{digits(files)}</span>}
                </button>
                <button
                  type="button"
                  className={`island-tab-pin ${on ? "is-on" : ""}`}
                  aria-pressed={on}
                  disabled={full || (on && kept.length <= 1)}
                  title={on ? t("Unpin from the header") : full ? t("The header is full: unpin one first") : t("Pin to the header")}
                  aria-label={on ? t("Unpin from the header") : t("Pin to the header")}
                  onClick={() => togglePin(id)}
                >
                  {on ? <Pin size={10} className="fill-current" /> : <Pin size={10} />}
                </button>
              </div>
            );
          })}
        </div>
      )}
      <div
        key={p.tab}
        // kept, out of sight, under the tabs: a half-typed question or a scrolled list waits
        style={menu ? { display: "none" } : undefined}
        className={`island-panel min-h-0 flex-1 pt-3 ${switched ? "" : "is-first"}`}
      >
        {p.tab === "media" && (
          <MusicPanel
            music={p.music}
            player={p.player}
            track={p.track}
            lyrics={p.lyrics}
            ownLyrics={p.ownLyrics}
            calm={p.calm}
            volume={p.volume}
            wheelVolume={p.wheelVolume}
            musicSwitch={p.musicSwitch}
            onFocusChange={p.onAskFocus}
          />
        )}
        {p.tab === "radio" && <RadioPanel radio={p.radio} onFocusChange={p.onAskFocus} />}
        {p.tab === "focus" && <FocusTab focus={p.focus} timers={p.timers} now={p.now} />}
        <Suspense fallback={null}>
          {p.tab === "capture" && <CapturePanel {...p.capture} />}
          {p.tab === "mixer" && <MixerPanel />}
          {p.tab === "toggles" && <TogglesPanel h24={p.h24} />}
          {p.tab === "workbench" && <WorkbenchPanel {...p.workbench} />}
        </Suspense>
        {p.tab === "system" && <SystemPanel system={p.system} net={p.net} battery={p.battery} />}
        {p.tab === "today" && (
          <TodayPanel
            now={d}
            h24={p.h24}
            weather={p.weather}
            status={p.weatherStatus}
            sky={p.sky}
            calm={p.calm}
            temp={p.temp}
            battery={p.battery}
            reminders={p.reminders}
            onCancelReminder={p.onCancelReminder}
            countdowns={p.countdowns}
            more={p.todayMore}
            onMore={p.onTodayMore}
          />
        )}
        {p.tab === "ask" && p.ai && (
          <AskPanel
            ask={p.ask}
            ai={p.ai}
            focusSignal={p.askSignal}
            onFocusChange={p.onAskFocus}
            onClose={p.onClose}
          />
        )}
      </div>
    </div>
  );
}

/** How far the wheel has to turn for one step: one notch of a mouse wheel. */
const WHEEL_NOTCH = 40;

/**
 * A wheel handler that turns scrolling into whole steps, +1 down (or right)
 * and -1 up (or left). A mouse wheel gives one step a notch; a touchpad's
 * stream of small deltas adds up to the same, and turning back starts afresh.
 * The wheel is kept here, so the island's own wheel (the volume) never hears it.
 */
function useWheelSteps(onStep: (step: 1 | -1) => void) {
  const acc = useRef(0);
  return (e: React.WheelEvent) => {
    e.stopPropagation();
    // whichever way it mostly went; a sideways scroll counts too
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.sign(delta) !== Math.sign(acc.current)) acc.current = 0;
    acc.current += delta;
    if (Math.abs(acc.current) < WHEEL_NOTCH) return;
    onStep(acc.current > 0 ? 1 : -1);
    acc.current = 0;
  };
}

/** How long the Music tab is open before the hint comes, so it never greets you at the door. */
const HINT_AFTER_MS = 1400;
/** ...and how long it stays: it sits over the song's title, so not for good. */
const HINT_FOR_MS = 7000;

/**
 * "Click again for Spotify": once in a while, under the Music tab, until the
 * second click has been found. Only while there is another player to go to.
 */
function SwitchHint({ music, name, at }: { music: MusicTab; name: string; at: number }) {
  const t = useT();
  const want = music.hint && !!music.other && !music.soundOpen;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!want) return setShown(false);
    let off: ReturnType<typeof setTimeout>;
    const on = setTimeout(() => {
      setShown(true);
      music.hintShown();
      off = setTimeout(() => setShown(false), HINT_FOR_MS);
    }, HINT_AFTER_MS);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
    // counted once per showing, not on every render of the tab
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);
  if (!want || !shown) return null;
  return (
    <span className="island-tab-hint" role="note" style={{ insetInlineStart: at - 6 }} onClick={(e) => e.stopPropagation()}>
      <ArrowLeftRight size={11} />
      {t("Click again for {name}", { name })}
      <button
        type="button"
        title={t("Got it")}
        aria-label={t("Got it")}
        onClick={(e) => {
          e.stopPropagation();
          music.hintDone();
        }}
      >
        <X size={10} />
      </button>
    </span>
  );
}

/** "● Mic · Zoom" in the header while something is listening or watching. */
function PrivacyChip({ privacy, short }: { privacy: Privacy; short: boolean }) {
  const t = useT();
  const items = [
    ...privacy.camera.map((a) => ({ a, tone: CAMERA_TONE, what: t("Camera") })),
    ...privacy.mic.filter((a) => !privacy.camera.includes(a)).map((a) => ({ a, tone: MIC_TONE, what: t("Mic") })),
  ];
  if (!items.length) return null;
  const first = items[0];
  if (short) {
    return (
      <span className="me-2 flex items-center gap-1" title={items.map((x) => `${x.what} · ${x.a}`).join("\n")}>
        {[...new Set(items.map((x) => x.tone))].map((tone) => (
          <i key={tone} className="island-privacy-dot" style={{ background: tone, color: tone }} />
        ))}
      </span>
    );
  }
  return (
    <span className="me-2.5 flex items-center gap-1.5 rounded-full bg-white/8 px-2 py-0.5 text-[10.5px] text-white/70">
      <i className="island-privacy-dot" style={{ background: first.tone, color: first.tone }} />
      {first.what} · {first.a}
      {items.length > 1 ? ` +${digits(items.length - 1)}` : ""}
    </span>
  );
}

/* ---------------------------------------------------------------- focus */

type FocusView = "focus" | "timers" | "stopwatch";

const VIEWS = [
  { id: "focus", label: "Focus" },
  { id: "timers", label: "Timers" },
  { id: "stopwatch", label: "Stopwatch" },
] as const satisfies readonly { id: FocusView; label: string }[];

/** The focus timer, kitchen timers and a stopwatch, one at a time. */
function FocusTab({ focus, timers, now }: { focus: Focus; timers: Timers; now: number }) {
  const t = useT();
  // opens on whatever is counting, in the order the pill shows it: running
  // before paused, so a paused session doesn't hide a timer that is going
  const [view, setView] = useState<FocusView>(() =>
    focus.running
      ? "focus"
      : timers.soonest
        ? "timers"
        : timers.watch.running
          ? "stopwatch"
          : focus.active
            ? "focus"
            : timers.timers.length
              ? "timers"
              : timers.watch.active
                ? "stopwatch"
                : "focus",
  );
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="island-seg" role="tablist">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            className={view === v.id ? "is-on" : ""}
            onClick={() => setView(v.id)}
          >
            {t(v.label)}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {view === "focus" ? (
          <FocusPanel focus={focus} />
        ) : view === "timers" ? (
          <TimersView timers={timers} now={now} />
        ) : (
          <StopwatchView timers={timers} />
        )}
      </div>
    </div>
  );
}

const MODES = [
  { id: "focus", label: "Focus" },
  { id: "short", label: "Break" },
  { id: "long", label: "Long break" },
] as const satisfies readonly { id: FocusMode; label: string }[];

function FocusPanel({ focus }: { focus: Focus }) {
  const t = useT();
  const lit = focus.done % 4 === 0 && focus.done > 0 ? 4 : focus.done % 4;
  return (
    <div className="flex h-full items-center gap-5">
      <Ring value={focus.progress} size={100} stroke={7}>
        <div className="text-center">
          <div className="text-[22px] leading-none font-bold tabular-nums text-white">{mmss(focus.left)}</div>
          <div className="mt-1 text-[10px] font-semibold text-white/45">
            {focus.running ? t("remaining") : focus.active ? t("paused") : t("ready")}
          </div>
        </div>
      </Ring>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex gap-1.5">
          {MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => focus.setMode(m.id)}
              className={`island-chip ${focus.mode === m.id ? "is-on" : ""}`}
            >
              {t(m.label)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button className="island-pill-btn" onClick={focus.running ? focus.pause : focus.start}>
            {focus.running ? (
              <Pause size={13} className="fill-current" />
            ) : (
              <Play size={13} className="fill-current" />
            )}
            {focus.running ? t("Pause") : focus.active ? t("Resume") : t("Start")}
          </button>
          <button className="island-icon-btn island-icon-btn-bg" title={t("Reset")} onClick={focus.reset}>
            <RotateCcw size={14} />
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-semibold text-white/45">
          <span className="flex gap-1">
            {[0, 1, 2, 3].map((n) => (
              <i
                key={n}
                className="block size-1.5 rounded-full transition-colors"
                style={{ background: n < lit ? "var(--accent)" : "rgba(255,255,255,0.16)" }}
              />
            ))}
          </span>
          {focus.done === 0
            ? t("No sessions yet today")
            : focus.done === 1
              ? t("{n} session today", { n: 1 })
              : t("{n} sessions today", { n: focus.done })}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- system */

function SystemPanel({ system, net, battery }: { system?: SystemStats; net?: NetStats; battery?: BatteryStats }) {
  const t = useT();
  const gb = (b: number) => (b / 1024 ** 3).toFixed(1);
  const left = (s: number) => t("{h}h {m}m left", { h: Math.floor(s / 3600), m: Math.round((s % 3600) / 60) });
  return (
    <div className="grid h-full grid-cols-4 gap-2.5">
      <Stat
        icon={<Cpu size={12} />}
        label={t("CPU")}
        value={system ? digits(Math.round(system.cpu)) : "–"}
        unit="%"
        bar={system ? system.cpu / 100 : 0}
        foot={system?.cpuCores.length ? t("{n} cores", { n: system.cpuCores.length }) : undefined}
      />
      <Stat
        icon={<MemoryStick size={12} />}
        label={t("Memory")}
        value={system ? digits(Math.round(system.memPct)) : "–"}
        unit="%"
        bar={system ? system.memPct / 100 : 0}
        foot={system ? t("{used} / {total} GB", { used: digits(gb(system.memUsed)), total: digits(gb(system.memTotal)) }) : undefined}
      />
      {battery?.present ? (
        <Stat
          icon={battery.charging ? <BatteryCharging size={12} /> : <BatteryMedium size={12} />}
          label={t("Battery")}
          value={digits(Math.round(battery.percent))}
          unit="%"
          bar={battery.percent / 100}
          colour={battery.charging ? "#4ade80" : battery.percent <= 20 ? "#f87171" : undefined}
          foot={battery.charging ? t("Charging") : battery.secsLeft ? left(battery.secsLeft) : t("On battery")}
        />
      ) : (
        <Stat icon={<BatteryCharging size={12} />} label={t("Power")} value={t("AC")} bar={1} colour="#4ade80" foot={t("Plugged in")} />
      )}
      <div className="island-stat">
        <div className="island-stat-label">
          <ArrowDown size={12} /> {t("Network")}
          <button
            className="ms-auto -me-1 text-white/40 transition-colors hover:text-white"
            title={t("All about this PC")}
            aria-label={t("All about this PC")}
            onClick={() => void openManagerSettings("machine").catch(() => {})}
          >
            <ArrowUpRight size={13} className="rtl:-scale-x-100" />
          </button>
        </div>
        <div className="mt-auto text-[15px] leading-tight font-bold tabular-nums text-white">
          {net ? bytesPerSec(net.downBps) : "–"}
        </div>
        <div className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold tabular-nums text-white/45">
          <ArrowUp size={10} />
          {net ? bytesPerSec(net.upBps) : "–"}
        </div>
      </div>
    </div>
  );
}

function Stat({ icon, label, value, unit, bar, colour, foot }: {
  icon: ReactNode;
  label: string;
  value: string;
  unit?: string;
  bar: number;
  colour?: string;
  foot?: string;
}) {
  return (
    <div className="island-stat">
      <div className="island-stat-label">
        {icon} {label}
      </div>
      <div className="mt-auto flex items-baseline gap-0.5">
        <span className="text-[24px] leading-none font-bold tabular-nums text-white">{value}</span>
        {unit && <span className="text-[11px] font-semibold text-white/45">{unit}</span>}
      </div>
      <div className="mt-2">
        <Bar value={bar} colour={colour} height={3} />
      </div>
      {foot && <div className="mt-1.5 truncate text-[9.5px] font-semibold text-white/40">{foot}</div>}
    </div>
  );
}
