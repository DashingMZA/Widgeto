import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  fetchBattery, fetchNet, fetchSystem, fetchWeather, fetchWhereami,
  type BatteryStats, type Source, type Weather,
} from "@/shared/ipc/commands";
import type { Mic } from "@/shared/ipc/capture";
import {
  ISLAND_EVT, ISLAND_SIDE_PAD, ISLAND_WINDOW, type BtChange, type CaptureAct, type Clip, type External, type FileDrag, type FoundText, type Privacy,
} from "@/shared/island/protocol";
import type { CaptureOptions, IslandAlign } from "@/shared/types/settings";
import { isTauri } from "@/shared/lib/env";
import { invoke, useIslandBridge, useTauriEvent, type Simulate } from "./data/bridge";
import { useVolume } from "./data/useVolume";
import { useIslandMedia } from "./data/useMedia";
import { useIslandLyrics, useLyricsHidden } from "./data/useLyrics";
import { useIslandRadio, type RadioRemote } from "./data/useIslandRadio";
import { useIslandPlayer, type PlayerRemote } from "./data/useIslandPlayer";
import { MUSIC_LIST_DEFAULT, MUSIC_LIST_MAX_H, MUSIC_LIST_MIN, useMusicTab } from "./data/useMusicTab";
import { useFocus, type FocusMode } from "./data/useFocus";
import { useActivities, type Activity } from "./data/useActivities";
import { useAsk } from "./data/useAsk";
import { REC_TONE, useCapture, type CaptureCtl, type CaptureView } from "./data/useCapture";
import { useClock, usePoll, useSettled } from "./data/usePoll";
import { SAMPLE_BATTERY, SAMPLE_NET, SAMPLE_SYSTEM, SAMPLE_WEATHER } from "./data/sample";
import { CALM, GROW, SETTLE } from "./lib/spring";
import { chime } from "./lib/chime";
import { IdleCompact, LyricCompact, MediaCompact, PlayerCompact, PrivacyDots, RadioCompact, RecCompact, TimerBubble, TimerCompact, VolumeHud, type PillClock } from "./views/Compact";
import { CAMERA_TONE, MIC_TONE } from "./views/glyphs";
import { Toast } from "./views/Toast";
import { TuckHandle } from "./views/TuckHandle";
import { Expanded, preloadPanels, TAB_ORDER, tabMenuHeight, type ExpandedProps, type Tab } from "./views/Expanded";
import { ResizeHandles, useAskSize, type Size } from "./views/ResizeHandles";
import { todayFacts, todayHeight, type WeatherStatus } from "./views/TodayPanel";
import { digits, t, useT } from "./i18n";
import { fmtNumber } from "@/shared/i18n/format";
import { getLang, isRtl } from "@/shared/i18n/locale";
import { FOCUS_DONE_EVT, INBOX_EVT, type Reminder } from "@/shared/widgets/inbox";
import { whenLabel } from "@/shared/reminders/label";
import { useReminders } from "./data/useReminders";
import { useCountdowns } from "./data/useCountdowns";
import { newsOf } from "@/shared/countdown/label";
import type { Upcoming } from "@/shared/countdown/next";
import { leftOf as timeLeft, useTimers } from "./data/useTimers";
import { useDuration } from "./views/TimersPanel";
import { SAMPLE_DROP, useWorkbench } from "./data/useWorkbench";
import { RestEffect } from "@/shared/island/RestEffect";
import { sceneOf, skyAt } from "@/shared/weather/sky";
import { weatherProblem } from "@/shared/weather/problem";
import { useOnline } from "@/shared/lib/useOnline";

type Mode = "hidden" | "tucked" | "idle" | "media" | "timer" | "rec" | "volume" | "toast" | "expanded";
/** A reading, with what the island needs to say how old it is. */
type IslandWeather = Weather & { fetchedAt?: number; source?: Source };

/** A countdown's colour on its day: the green of sabzeh, the pink of a cake. */
const COUNT_TONE = { nowruz: "#4ade80", birthday: "#f472b6", date: "var(--accent)" } as const;
/** The year turned within this long ago: near enough to chime for. */
const NOWRUZ_CHIME_MS = 2 * 60_000;

/** What counts as an activity for the glow and the scene: everything shown in the closed island but rest. */
const ACTIVITY_MODES: ReadonlySet<Mode> = new Set(["media", "timer", "rec", "volume", "toast"]);

interface Shape {
  w: number;
  h: number;
  r: number;
}

const SHAPES: Record<Mode, Shape> = {
  hidden: { w: 150, h: 30, r: 15 },
  tucked: { w: 64, h: 8, r: 8 },
  idle: { w: 176, h: 34, r: 17 },
  media: { w: 236, h: 34, r: 17 },
  timer: { w: 216, h: 34, r: 17 },
  rec: { w: 196, h: 34, r: 17 },
  volume: { w: 264, h: 38, r: 19 },
  toast: { w: 372, h: 70, r: 34 },
  expanded: { w: 468, h: 192, r: 40 },
};

/**
 * The open island is as wide as what it shows needs: the plain tabs keep the
 * first size, and the ones with more on them (a player, a list, a forecast)
 * open wider rather than squeezing it in.
 */
const WIDE = 528;

/** The Radio tab opens taller: room for a row or two of stations under the controls. */
const RADIO_OPEN: Shape = { w: WIDE, h: 262, r: 40 };

/** The Capture tab is as tall as what it shows, and the Mixer has a list. */
const CAPTURE_OPEN: Record<CaptureView, Shape> = {
  home: { w: 468, h: 282, r: 40 },
  colour: { w: 468, h: 384, r: 40 },
  recent: { w: 468, h: 320, r: 40 },
};
const MIXER_OPEN: Shape = { w: WIDE, h: 340, r: 40 };
/** The Focus tab: its Focus · Timers · Stopwatch switch on top of the panel. */
const FOCUS_OPEN: Shape = { w: 468, h: 236, r: 40 };
/** Quick toggles: a row of tiles with the brightness slider under them. */
const TOGGLES_OPEN: Shape = { w: 468, h: 210, r: 40 };
/** The workbench: the files on one side, the tools for them on the other. */
const WORKBENCH_OPEN: Shape = { w: WIDE, h: 286, r: 40 };
/** System: four readings across, with room for their numbers. */
const SYSTEM_OPEN: Shape = { w: WIDE, h: 192, r: 40 };
/** Today is as tall as what it has to show (see todayHeight); never less than this. */
const TODAY_MIN_H = 160;
/** How far around the island a file being dragged up is caught, in island units. */
const DROP_MARGIN = 14;
/** Tucked away, a file has to be held over the handle this long before the island comes out for it. */
const TUCK_HOLD_MS = 1200;
/** A pop-out with more than one button. */
const TOAST_WIDE: Shape = { w: 430, h: 70, r: 34 };

/** The music pill while a line is being sung: room for the words between cover and bars. */
const MEDIA_LYRICS: Shape = { w: 340, h: 34, r: 17 };
/** The Music tab with its list folded away: the card, and the list's header under it. */
const MUSIC_OPEN: Shape = { w: WIDE, h: 226, r: 40 };
/** ...another app's song, which has no list: just the card. */
const MUSIC_CARD: Shape = { w: WIDE, h: 196, r: 40 };
/** ...with the lyrics showing: the transport moves down to make way for them. */
const MUSIC_LYRICS: Shape = { w: WIDE, h: 352, r: 40 };
/** The own player's sound settings, in the card's place. */
const MUSIC_SOUND: Shape = { w: WIDE, h: 318, r: 40 };
/** How much shorter the Music tab is without the list's header line. */
const LIST_HEADER = 30;

/** Extra pill width per privacy dot, and for the muted microphone. */
const DOT_W = 13;
const OFF_W = 17;
/** How long the volume pop-out lingers after the last change. */
const HUD_MS = 1400;
/** How long the hotkey holds the island open waiting for the field to take focus. */
const ASK_HOLD_MS = 4000;
/** How long the open island takes to fold up, before the screen is frozen. */
const FOLD_MS = 450;
/** One notch of the scroll wheel over the island. */
const WHEEL_STEP = 0.04;

/** The tucked handle reaches out a little under the pointer, to say "click me". */
const TUCKED_HOVER: Shape = { w: 92, h: 12, r: 10 };
/** Remembered across restarts: tucking it away is a choice, not a moment. */
const TUCK_KEY = "widgeto.island.tucked";
const readTucked = () => {
  try {
    return localStorage.getItem(TUCK_KEY) === "1";
  } catch {
    return false;
  }
};

/** Notch style: how far the top corners flare into the screen edge, from a share of the bottom radius. */
const EAR_MIN = 4;
const EAR_MAX = 32;
const earOf = (s: Shape, ratio: number) => Math.round(Math.min(EAR_MAX, Math.max(EAR_MIN, s.r * ratio)));

const BUBBLE = 34;
const BUBBLE_GAP = 8;

/** Bigger shapes grow with a little bounce; smaller ones settle flat. */
const area = (s: Shape) => s.w * s.h;

/** Hover out: close quickly, with just enough grace to forgive a pointer grazing the edge. (Hover in is a setting.) */
const CLOSE_DELAY = 120;
/** Room under the open island for its shadow, so a stretched chat never runs off the window. */
const BOTTOM_ROOM = 30;

/** Where the island (and the bubble beside it) starts, in island units across its window. */
const leftOf = (align: IslandAlign, width: number, room: number) =>
  align === "left" ? ISLAND_SIDE_PAD : align === "right" ? room - ISLAND_SIDE_PAD - width : (room - width) / 2;

/**
 * Where something laid out at the island's final width sits inside the shape
 * while it morphs, as a CSS `left`: pinned to whatever stays put as the shape
 * grows and springs — its left edge, its right edge, or its centre, by the
 * alignment — so it holds still on the screen and the shape only reveals it.
 * Anchored to the centre whatever the alignment, it would slide sideways and
 * wobble with the spring whenever the island is set to a side.
 */
const pinnedLeft = (align: IslandAlign, full: number) =>
  align === "left" ? "0px" : align === "right" ? `calc(100% - ${full}px)` : `calc(50% - ${full / 2}px)`;

/** Up to the next even number: a centred island splits its width evenly either side. */
const even = (n: number) => Math.ceil(n / 2) * 2;

/**
 * The island's left and width as CSS, snapped to whole screen pixels on every
 * frame of its spring.
 *
 * Mid-spring the box passes through fractions of a pixel — left 168.23, width
 * 483.53 — and everything inside it is drawn again each frame at that frame's
 * fraction. The views hold still in layout, but their text and icons come out
 * a sub-pixel different from one frame to the next, and the whole content
 * shimmers and shakes as the island opens. Snapped, the content lands on the
 * same pixels every frame, exactly as when it is still.
 *
 * So the spring drives two registered properties instead of left and width
 * (see island.css): the width, and the point that stays put as the island
 * grows (its left edge, centre or right edge, by the alignment). Both are
 * rounded to screen pixels, a centred width to an even number of them so it
 * grows by the same whole pixel on each side, and the left is worked out from
 * the two. The height is snapped the same way: a fraction of a pixel there
 * still changes how the whole island is drawn. `snap` is one screen pixel in
 * island units.
 */
function snappedBox(align: IslandAlign, x: number, w: number, h: number, snap: number) {
  const k = align === "left" ? 0 : align === "right" ? 1 : 0.5;
  const width = `round(var(--iw), ${(k === 0.5 ? 2 : 1) * snap}px)`;
  return {
    "--iw": `${w}px`,
    "--ia": `${x + k * w}px`,
    "--ih": `${h}px`,
    width,
    left: k === 0 ? `round(var(--ia), ${snap}px)` : `calc(round(var(--ia), ${snap}px) - ${k} * ${width})`,
    // the top never moves, so a whole-pixel height keeps the bottom on whole pixels too
    height: `round(var(--ih), ${snap}px)`,
  } as React.CSSProperties;
}

export default function Island() {
  // re-render on a language switch, for the strings built right here
  useT();
  const live = isTauri();
  const { cfg, nativeHover, fullscreen, volume: nativeVolume, privacy, caps, mic, simulate } = useIslandBridge();

  /* ---------------------------------------------------------------- hover */
  const [domHover, setDomHover] = useState(false);
  // In the app the native watcher decides: once cursor events are switched
  // off, the page never hears the pointer leave.
  const hover = live ? nativeHover : domHover;
  const hoverRef = useRef(hover);
  hoverRef.current = hover;
  const [expanded, setExpanded] = useState(false);
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const [tab, setTab] = useState<Tab>("today");
  // the open island is showing every tab at once
  const [tabMenu, setTabMenu] = useState(false);
  // Which tab fits what is going on; filled in below, once the feeds are read.
  // It is asked as the island opens, so the open island is drawn once, on the
  // right tab, instead of on the last one and then again on the right one.
  const pickTab = useRef<() => Tab | null>(() => null);
  // a file is being dragged over the island: it opens on the workbench to take it
  const [dropping, setDropping] = useState(false);
  const droppingRef = useRef(dropping);
  droppingRef.current = dropping;
  const expand = useCallback(() => {
    if (expandedRef.current) return;
    const next = droppingRef.current ? "workbench" : pickTab.current();
    if (next) setTab(next);
    setExpanded(true);
  }, []);
  // set to click-to-open, a click opens it and it stays until the pointer leaves
  const clickOnly = cfg.openOn === "click";
  const [clicked, setClicked] = useState(false);
  useEffect(() => {
    if (!hover) setClicked(false);
  }, [hover]);

  /* ----------------------------------------------------------------- tuck */
  // Tucked, the island shrinks to a slim handle on the top edge and stays out
  // of the way of tab strips and title bars: hovering it no longer opens it.
  const [tucked, setTuckedState] = useState(readTucked);
  const tuckedRef = useRef(tucked);
  tuckedRef.current = tucked;
  // which way it last moved: a squash on the way in, a drop on the way out
  const [tuckAnim, setTuckAnim] = useState<"in" | "out" | undefined>(undefined);
  // after coming back, wait for the pointer to leave before hover opens it
  const [hoverHold, setHoverHold] = useState(false);
  useEffect(() => {
    if (!hover) setHoverHold(false);
  }, [hover]);

  const setTucked = useCallback((next: boolean) => {
    if (next === tuckedRef.current) return;
    tuckedRef.current = next;
    setTuckedState(next);
    setTuckAnim(next ? "in" : "out");
    try {
      localStorage.setItem(TUCK_KEY, next ? "1" : "0");
    } catch {
      /* storage unavailable: it just won't be remembered */
    }
    if (next) {
      (document.activeElement as HTMLElement | null)?.blur();
      setExpanded(false);
      setHud(false);
    } else {
      setHoverHold(hoverRef.current);
    }
  }, []);
  useTauriEvent<boolean | null>(ISLAND_EVT.tuck, (v) => setTucked(v ?? !tuckedRef.current));

  /* ------------------------------------------------------------------ ask */
  const ai = cfg.ai;
  const ask = useAsk(ai);
  // typing or waiting on an answer holds the island open after the pointer leaves
  const [askFocused, setAskFocused] = useState(false);
  const [askHold, setAskHold] = useState(false);
  const [askSignal, setAskSignal] = useState(0);
  // dragging the chat bigger can take the pointer outside the island
  const [resizing, setResizing] = useState(false);
  const pinned = askFocused || askHold || ask.streaming || resizing;
  const onAskFocus = useCallback((f: boolean) => {
    setAskFocused(f);
    if (f) setAskHold(false);
  }, []);
  useEffect(() => {
    if (!askHold) return;
    const t = setTimeout(() => setAskHold(false), ASK_HOLD_MS);
    return () => clearTimeout(t);
  }, [askHold]);

  // the tabs switched on, in their usual order; Ask needs AI switched on too
  const hasAi = !!ai;
  const hiddenKey = cfg.hiddenTabs.join(",");
  const tabs = useMemo<Tab[]>(() => {
    const off = hiddenKey.split(",");
    const on = TAB_ORDER.filter((t) => (t === "ask" ? hasAi : !off.includes(t)));
    return on.length ? on : ["today"];
  }, [hasAi, hiddenKey]);
  useEffect(() => {
    if (!tabs.includes(tab)) setTab(tabs[0]);
  }, [tabs, tab]);

  const openAsk = useCallback(() => {
    // the Ask hotkey always brings it back
    setTucked(false);
    setTab("ask");
    setAskHold(true);
    setExpanded(true);
    setAskSignal((n) => n + 1);
    if (isTauri()) {
      // the hotkey grants this app the foreground, so the field can take keys
      void import("@tauri-apps/api/window").then(({ getCurrentWindow }) =>
        getCurrentWindow().setFocus().catch(() => {}),
      );
    }
  }, [setTucked]);
  useTauriEvent<null>(ISLAND_EVT.ask, () => openAsk());

  const closeAsk = useCallback(() => {
    setAskHold(false);
    (document.activeElement as HTMLElement | null)?.blur();
    setExpanded(false);
  }, []);

  /* ------------------------------------------------------------ workbench */
  const bench = useWorkbench();
  const benchOn = tabs.includes("workbench");
  // what is being dragged over, once the island's drop target has seen it
  const [incoming, setIncoming] = useState<string[]>([]);
  const addRef = useRef(bench.add);
  addRef.current = bench.add;
  const takeDrop = useCallback((paths: string[]) => {
    setDropping(false);
    setIncoming([]);
    if (!paths.length) return;
    addRef.current(paths);
    // the pointer is resting on the island now: stay open on the workbench
    setTab("workbench");
    setHoverHold(false);
    setClicked(true);
  }, []);
  const startDrop = useCallback(() => {
    setTab("workbench");
    setDropping(true);
  }, []);
  const endDrop = useCallback(() => {
    setDropping(false);
    setIncoming([]);
  }, []);
  const benchOnRef = useRef(benchOn);
  benchOnRef.current = benchOn;
  // Tucked away, a file passing over the top edge is no reason to come out:
  // it has to be held on the handle a moment first, which the handle shows
  // by reaching out while it waits.
  const [arming, setArming] = useState(false);
  const armTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const near = useCallback(() => {
    if (droppingRef.current || armTimer.current) return;
    if (!tuckedRef.current) return startDrop();
    setArming(true);
    armTimer.current = setTimeout(() => {
      armTimer.current = undefined;
      setArming(false);
      startDrop();
    }, TUCK_HOLD_MS);
  }, [startDrop]);
  const away = useCallback(() => {
    clearTimeout(armTimer.current);
    armTimer.current = undefined;
    setArming(false);
    endDrop();
  }, [endDrop]);
  useEffect(() => () => clearTimeout(armTimer.current), []);
  // The native watcher sees a drag-and-drop coming up to the island before
  // the drop target does: open on the workbench right away, so there is
  // somewhere to drop without ever reaching for the tab.
  useTauriEvent<boolean>(ISLAND_EVT.dragNear, (on) => {
    if (!benchOnRef.current) return;
    if (on) near();
    else away();
  });
  useTauriEvent<FileDrag>(ISLAND_EVT.files, (d) => {
    if (!benchOnRef.current) return;
    // text or a link carries no paths; only files go on the workbench
    if (d.kind === "enter") {
      if (d.paths.length) {
        setIncoming(d.paths);
        near();
      }
    } else if (d.kind === "drop") {
      // dropped on the handle before it came out: still taken
      clearTimeout(armTimer.current);
      armTimer.current = undefined;
      setArming(false);
      takeDrop(d.paths);
    } else away();
  });
  // the browser preview has nothing to drag; DevPanel pretends
  const simulateDrop = useCallback(() => {
    startDrop();
    setTimeout(() => setIncoming(SAMPLE_DROP), 500);
    setTimeout(() => takeDrop(SAMPLE_DROP), 1900);
  }, [startDrop, takeDrop]);

  const askAboutFile = useCallback(
    (name: string, text: string) => {
      setTab("ask");
      setAskHold(true);
      ask.ask(
        `Here is the file "${name}":\n\n${text}\n\nTell me briefly what this is and what is in it.`,
        t("About {name}", { name }),
      );
    },
    [ask],
  );

  // a pop-out with a button is there to be pressed: resting on it must not
  // swap it for the open island, though a click beside the button still does
  const [offering, setOffering] = useState(false);

  /** open on the Capture tab, whatever is going on */
  const [captureView, setCaptureView] = useState<CaptureView>("home");
  const openCapture = useCallback(
    (view: CaptureView) => {
      setTucked(false);
      setTab("capture");
      setCaptureView(view);
      setHoverHold(false);
      setClicked(hoverRef.current);
      setAskHold(true);
      setExpanded(true);
    },
    [setTucked],
  );
  // a field that goes away while it has the focus never says it lost it
  const capturing = tab === "capture";
  useEffect(() => () => setAskFocused(false), [captureView, capturing]);
  useEffect(() => {
    if (!expanded) setCaptureView("home");
  }, [expanded]);

  const byPointer = clickOnly ? clicked && hover : hover && !hoverHold && (!offering || clicked);
  // folded out of the way while text is picked off the screen
  const [picking, setPicking] = useState(false);
  // a file dragged up opens even the tucked island, and at once
  const want = (((byPointer || pinned) && !tucked) || dropping) && !picking;
  const openDelay = clickOnly || dropping ? 0 : cfg.openDelay;
  useEffect(() => {
    const t = setTimeout(() => (want ? expand() : setExpanded(false)), want ? openDelay : CLOSE_DELAY);
    return () => clearTimeout(t);
    // the delay only matters on the way in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);
  const open = useCallback(() => {
    setClicked(true);
    expand();
  }, [expand]);

  /* ----------------------------------------------------------------- feeds */
  const track = useIslandMedia();
  const radio = useIslandRadio();
  const player = useIslandPlayer();
  const music = useMusicTab(player, track);
  // back to the player whenever the island closes
  const setSoundOpen = music.setSoundOpen;
  useEffect(() => {
    if (!expanded) setSoundOpen(false);
  }, [expanded, setSoundOpen]);
  const { data: battery } = usePoll(fetchBattery, 20_000, live, live ? undefined : SAMPLE_BATTERY);
  // the island's city (or the Weather widget's): follow it as soon as it
  // changes, once typing settles; or roughly where this PC is
  const place = useSettled(cfg.weatherPlace, 800);
  const at = cfg.weatherAt;
  const here = cfg.weatherHere;
  const weatherFn = useCallback(async () => {
    const read = async () => {
      if (!here) return fetchWeather(place ?? "", at?.lat, at?.lon);
      const me = await fetchWhereami();
      if (me.lat == null || me.lon == null) throw new Error("no location");
      return fetchWeather(me.city ?? "", me.lat, me.lon);
    };
    const w = await read();
    return { ...w, fetchedAt: Date.now() - w.age * 1000 };
  }, [here, place, at?.lat, at?.lon]);
  const weatherWanted = here || !!place;
  const wx = usePoll<IslandWeather>(
    weatherFn,
    15 * 60_000,
    live && weatherWanted,
    live ? undefined : SAMPLE_WEATHER,
    here ? "here" : at ? `${place}@${at.lat},${at.lon}` : place,
    60_000,
  );
  const weather = live && !weatherWanted ? undefined : wx.data;
  // ask again as soon as the network is back
  const online = useOnline();
  const wasOnline = useRef(online);
  const retryWeather = wx.refresh;
  useEffect(() => {
    if (online && !wasOnline.current) retryWeather();
    wasOnline.current = online;
  }, [online, retryWeather]);
  const weatherStatus: WeatherStatus = {
    problem: live && weatherWanted && wx.error ? weatherProblem(wx.error, online) : null,
    behind:
      live && weather?.fetchedAt != null && (!online || !!wx.error || weather.source === "stale")
        ? weather.fetchedAt
        : null,
    online,
    retrying: wx.retrying,
    retry: retryWeather,
  };

  // tucked, pop-outs wait (and go stale) instead of covering the top of the screen
  // a reminder or a finished timer comes out of the tuck to be seen; behind a
  // full-screen app, or under the open island, it waits
  const activities = useActivities(
    expanded || tucked || (fullscreen && cfg.hideInFullscreen),
    hover,
    expanded || (fullscreen && cfg.hideInFullscreen),
  );
  const { push: queueActivity, refresh: refreshActivity, dismiss } = activities;
  useEffect(() => setOffering(!!activities.current?.actions), [activities.current]);
  // ...and the handle glows briefly in the activity's colour instead
  const [ping, setPing] = useState({ n: 0, tone: "#fff" });
  const push = useCallback(
    (a: Omit<Activity, "id" | "at">) => {
      queueActivity(a);
      if (tuckedRef.current) setPing((p) => ({ n: p.n + 1, tone: a.tone ?? "#fff" }));
    },
    [queueActivity],
  );

  const onFocusDone = useCallback(
    (m: FocusMode) => {
      chime();
      push(
        m === "focus"
          ? { icon: "focus", title: t("Focus session done"), subtitle: t("Time for a break"), tone: "var(--accent)" }
          : { icon: "break", title: t("Break’s over"), subtitle: t("Ready when you are"), tone: "#60a5fa" },
      );
    },
    [push],
  );
  const focus = useFocus(cfg.focus, onFocusDone);

  const sysActive = expanded && tab === "system";
  const { data: system } = usePoll(fetchSystem, 2000, live && sysActive, live ? undefined : SAMPLE_SYSTEM);
  const { data: net } = usePoll(fetchNet, 2000, live && sysActive, live ? undefined : SAMPLE_NET);

  const clockwork = useClock();
  const now = clockwork.now;
  // the days ahead, opened under Today's sky card
  const [todayMore, setTodayMore] = useState(false);
  // where the sun is at the weather's place, for its glyph, its card and the scene
  const sky = weather ? skyAt(weather, now) : "day";
  const scene = cfg.effect === "weather" ? sceneOf(weather, sky) : cfg.effect;

  // tucked away or behind a full-screen app, nobody is reading along
  const unseen = tucked || (fullscreen && cfg.hideInFullscreen && !expanded);
  const lyricsShown = useLyricsHidden();
  const lyrics = useIslandLyrics(
    { key: track.key, media: track.media, positionAt: track.positionAt, playing: !!track.media?.playing },
    cfg.lyrics,
    !unseen,
    lyricsShown,
  );
  // the own player's songs have words too, looked up the same way
  const song = player.state.current;
  const ownMedia = useMemo(
    () => (song ? { title: song.title, artist: song.artist, durationSec: player.state.durationSec || song.secs } : undefined),
    [song, player.state.durationSec],
  );
  const ownLyrics = useIslandLyrics(
    { key: song ? `own:${song.id}` : null, media: ownMedia, positionAt: player.positionAt, playing: player.state.playing },
    cfg.lyrics,
    !unseen,
    lyricsShown,
  );

  /* ---------------------------------------------------------------- volume */
  const [hud, setHud] = useState(false);
  const hudTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const allowHudRef = useRef(cfg.activities);
  allowHudRef.current = cfg.activities;
  const showHud = useCallback(() => {
    // the open panel already has a slider; a pop-out on top would be noise
    if (expandedRef.current || tuckedRef.current || !allowHudRef.current) return;
    setHud(true);
    clearTimeout(hudTimer.current);
    hudTimer.current = setTimeout(() => setHud(false), HUD_MS);
  }, []);
  useEffect(() => () => clearTimeout(hudTimer.current), []);
  useEffect(() => {
    if (expanded) setHud(false);
  }, [expanded]);

  const volume = useVolume(nativeVolume, live, showHud);

  // changes made outside the island — the keyboard keys, the mixer
  const baseVolume = useRef(nativeVolume);
  useEffect(() => {
    const was = baseVolume.current;
    baseVolume.current = nativeVolume;
    if (!was || !nativeVolume) return;
    if (was.muted !== nativeVolume.muted || Math.abs(was.level - nativeVolume.level) > 0.004) showHud();
  }, [nativeVolume, showHud]);

  // scroll over the closed island to change the volume; open, only the Music
  // tab's card does (it turns the volume it shows), and every other tab keeps
  // the wheel for its own lists
  const wheelAcc = useRef(0);
  const onWheel = (e: React.WheelEvent) => {
    if (tucked || expanded || !cfg.wheelVolume) return;
    wheelAcc.current += e.deltaY;
    if (Math.abs(wheelAcc.current) < 40) return;
    volume.nudge(wheelAcc.current < 0 ? WHEEL_STEP : -WHEEL_STEP);
    wheelAcc.current = 0;
  };

  /* ------------------------------------------------------------ activities */
  const allow = cfg.activities;
  useActivityTriggers({ allow, push, track, battery });
  useRadioTriggers({ allow, push, radio });
  usePlayerTriggers({ allow, push, player });
  usePresenceTriggers({ allow, push, privacy, caps, mic });
  const allowRef = useRef(allow);
  allowRef.current = allow;
  useTauriEvent<string>(INBOX_EVT.note, (line) => {
    if (allowRef.current) push({ icon: "note", title: line, subtitle: t("Saved to Notes"), tone: "#fbbf24" });
  });
  useTauriEvent<string>(INBOX_EVT.task, (line) => {
    if (allowRef.current) push({ icon: "note", title: line, subtitle: t("Added as a task"), tone: "#fbbf24" });
  });
  // the Focus Timer widget's own sessions get the same chime and pop-out
  useTauriEvent<FocusMode>(FOCUS_DONE_EVT, (mode) => {
    if (allowRef.current) onFocusDone(mode);
  });

  const readImage = useCallback(async () => {
    const out = await readText("ocr_clipboard");
    if (out) push(out);
  }, [push]);

  // something new on the clipboard; the native side only watches while this is on
  const clipOn = allow && cfg.clipboard;
  useEffect(() => {
    if (live) void invoke("island_clipboard", { on: clipOn }).catch(() => {});
  }, [live, clipOn]);
  useTauriEvent<Clip>(ISLAND_EVT.clip, (c) => {
    // copied from inside the island: its own button already said so
    if (!allowRef.current || expandedRef.current) return;
    push(clipActivity(c, readImage));
  });

  /* ---------------------------------------------------- text off the screen */
  // fold up first, so the open panel is not in the frozen picture
  const fold = useCallback(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    setClicked(false);
    setHoverHold(true);
    setAskHold(false);
    setPicking(true);
    setExpanded(false);
    await new Promise((done) => setTimeout(done, FOLD_MS));
  }, []);
  const unfold = useCallback(() => setPicking(false), []);

  // asked for, so the outcome shows whether or not pop-outs are switched on
  const readScreen = useCallback(
    async (fromPanel: boolean) => {
      if (fromPanel) await fold();
      const hint = t("Drag over the text to copy · Esc to cancel");
      const out = await readText("ocr_pick", { hint, rtl: isRtl(getLang()) });
      unfold();
      if (out) push(out);
    },
    [fold, unfold, push],
  );
  useTauriEvent<null>(ISLAND_EVT.ocr, () => void readScreen(false));

  /* --------------------------------------------------------------- capture */
  const cap = useCapture({ live, options: cfg.capture, mic, fold, unfold, push, open: openCapture });
  const capRef = useRef(cap);
  capRef.current = cap;
  useTauriEvent<CaptureAct>(ISLAND_EVT.act, (act) => {
    const c = capRef.current;
    if (act === "shot") void c.shot("area", false);
    else if (act === "colour") void c.colour(false);
    else c.toggle(act === "record" ? "screen" : "voice", "area", false);
  });
  // an option switched in the panel is the manager's setting
  const onOptions = useCallback(
    (patch: Partial<CaptureOptions>) => {
      if (simulate) simulate.setCfg((c) => ({ ...c, capture: { ...c.capture, ...patch } }));
      else void import("@tauri-apps/api/event").then(({ emitTo }) => emitTo("main", ISLAND_EVT.options, patch));
    },
    [simulate],
  );

  // a button on a pop-out
  const onAction = (run: () => void) => {
    // the pointer is still here; the outcome takes this one's place
    setHoverHold(true);
    dismiss();
    run();
  };

  // a new version is out; the dialog is waiting in the manager
  useTauriEvent<string>(ISLAND_EVT.update, (version) => {
    if (!allowRef.current) return;
    push({
      icon: "update",
      title: t("Widgeto {version} is ready", { version }),
      subtitle: t("Open Widgeto from the tray to install"),
      trailing: t("New"),
      tone: "#a78bff",
      ms: 7000,
    });
  });

  // a script or another app has something to say (`widgeto notify`, or the pipe)
  const externalRef = useRef(cfg.external);
  externalRef.current = cfg.external;
  const anonExternal = useRef(0);
  useTauriEvent<External>(ISLAND_EVT.external, (n) => {
    if (!allowRef.current || !externalRef.current) return;
    push(externalActivity(n, n.id ? `ext:${n.id}` : `ext#${++anonExternal.current}`));
  });

  // Bluetooth devices coming and going; the native side only looks while this is on
  const btOn = allow && cfg.bluetooth;
  const btRef = useRef(btOn);
  btRef.current = btOn;
  useEffect(() => {
    if (live) void invoke("bt_watch", { on: btOn }).catch(() => {});
  }, [live, btOn]);
  useTauriEvent<BtChange>(ISLAND_EVT.bt, (c) => {
    if (!btRef.current) return;
    // a battery that turned up late fills in the "connected" pop-out, if it is still around
    if (c.what === "battery") refreshActivity(btActivity(c));
    else push(btActivity(c));
  });

  /* ------------------------------------------------------------ reminders */
  // these ring whether or not other pop-outs are switched on: they were asked for
  const h24 = cfg.clock24h;
  const remindersRef = useRef<ReturnType<typeof useReminders> | null>(null);
  const onReminderDue = useCallback(
    (r: Reminder, late: boolean) => {
      chime();
      const rem = remindersRef.current;
      push({
        icon: "reminder",
        key: `rem:${r.id}`,
        title: r.text,
        subtitle: late
          ? t("Missed · was due {time}", { time: whenLabel(r.at, h24) })
          : r.taskId
            ? t("Task due now")
            : t("Reminder"),
        tone: REMINDER_TONE,
        sticky: true,
        ms: 15_000,
        actions: [
          ...(r.taskId ? [{ icon: "check" as const, label: t("Done"), run: () => void rem?.complete(r) }] : []),
          { icon: "snooze" as const, label: t("Snooze 10 min"), run: () => rem?.snooze(r, 10) },
        ],
      });
    },
    [push, h24],
  );
  const reminders = useReminders(now, onReminderDue);
  remindersRef.current = reminders;
  useTauriEvent<Reminder>(INBOX_EVT.remind, (r) => {
    reminders.reload();
    // the confirmation is like "Saved to Notes": only with pop-outs on. The
    // reminder itself, when it comes due, shows either way.
    if (!allowRef.current) return;
    push({
      icon: "reminder",
      title: r.text,
      subtitle: t("Reminder set · {time}", { time: whenLabel(r.at, h24) }),
      tone: REMINDER_TONE,
    });
  });

  /* ----------------------------------------------------------- countdowns */
  const onCountdownHere = useCallback(
    (u: Upcoming) => {
      // the year turning while somebody is watching gets a chime; a day that
      // was already here when the island came up does not
      if (u.kind === "nowruz" && Date.now() - u.at < NOWRUZ_CHIME_MS) chime();
      push({ icon: u.kind, key: `count:${u.id}`, ...newsOf(u), tone: COUNT_TONE[u.kind], sticky: true, quiet: true, ms: 8000 });
    },
    [push],
  );
  const countdowns = useCountdowns(cfg.countdown, now, allow, onCountdownHere);

  /* --------------------------------------------------------------- timers */
  const duration = useDuration();
  const onTimerDone = useCallback(
    (seconds: number) => {
      chime();
      push({
        icon: "alarm",
        key: `timer:${seconds}`,
        title: t("Timer done"),
        subtitle: duration(seconds),
        tone: "var(--accent)",
        sticky: true,
        ms: 8000,
      });
    },
    [push, duration],
  );
  const timers = useTimers(now, expanded && tab === "focus", onTimerDone);

  // how often all of this needs the time: every second while something shows
  // or counts seconds, otherwise now and then, and as something comes due
  const keepTime = clockwork.until;
  const inSeconds = expanded || !!timers.soonest || timers.watch.running || cap.rec.active;
  const nextDue = Math.min(
    ...reminders.list.filter((r) => r.at > now).map((r) => r.at),
    ...countdowns.filter((u) => u.at > now).map((u) => u.at),
  );
  useLayoutEffect(() => keepTime(inSeconds, nextDue), [keepTime, inSeconds, nextDue]);

  // what the pill counts: whatever is running, the focus timer first, then
  // the countdown ending soonest, then the stopwatch; a paused focus session
  // only once nothing else is going, so it never hides a timer that is
  const soonest = timers.soonest;
  const focusClock: PillClock = {
    label: focus.mode === "focus" ? t("Focus") : t("Break"),
    seconds: focus.left,
    progress: focus.progress,
    running: focus.running,
  };
  const clock: PillClock | null = focus.running
    ? focusClock
    : soonest
      ? (() => {
          const left = timeLeft(soonest, now);
          return { label: t("Timer"), seconds: left, progress: soonest.total ? 1 - left / soonest.total : 0, running: true };
        })()
      : timers.watch.running
        ? { label: t("Stopwatch"), seconds: Math.floor(timers.watch.ms / 1000), progress: (timers.watch.ms % 60_000) / 60_000, running: true }
        : focus.active
          ? focusClock
          : null;

  /* ------------------------------------------------------------ open on a tab */
  // the tab that matches what is going on, every time the island opens by
  // pointer; null keeps the one it is on (the Ask and Capture shortcuts pick
  // their own tab, and never come through here)
  pickTab.current = () => {
    // a conversation still being read keeps its place
    if (tab === "ask" && (ask.turns.length > 0 || ask.streaming)) return null;
    // a recording is there to be stopped
    if (cap.rec.active && tabs.includes("capture")) return "capture";
    if (cfg.defaultTab !== "auto" && tabs.includes(cfg.defaultTab)) return cfg.defaultTab;
    const wanted: Tab[] = [
      ...(player.on ? (["media"] as const) : []),
      ...(track.media?.playing ? (["media"] as const) : []),
      ...(radio.on ? (["radio"] as const) : []),
      ...(clock ? (["focus"] as const) : []),
      ...(track.media?.title ? (["media"] as const) : []),
      "today",
    ];
    return wanted.find((t) => tabs.includes(t)) ?? tabs[0];
  };

  // the first open is drawn once out of sight beforehand, so it is as smooth as the rest
  const warming = useWarmUp(expanded);

  /* ------------------------------------------------------------------ mode */
  const hidden = fullscreen && cfg.hideInFullscreen && !expanded;
  const toast = activities.current;
  // Widgeto's own player has the music pill first: it is what the user started here
  const playerPill = player.on;
  const playing = !playerPill && !!track.media?.playing;
  // the radio takes the media pill only while nothing else is playing
  const radioPill = !playerPill && !playing && radio.on;
  const mode: Mode = hidden
    ? "hidden"
    : tucked && !toast?.sticky && !dropping
      ? "tucked"
      : expanded
        ? "expanded"
        : hud
          ? "volume"
          : toast
            ? "toast"
            : cap.rec.active
            ? "rec"
            : playerPill || playing || radioPill
              ? "media"
              : clock
                ? "timer"
                : "idle";
  const bubble = mode === "media" && !!clock;
  // between lines — an intro, a solo — it is the ordinary music pill again
  const sung = mode !== "media" || radioPill ? null : playerPill ? ownLyrics.line : lyrics.line;
  // the Music tab: its list open, the sound settings, or the card with room for the lyrics
  const musicTab = mode === "expanded" && tab === "media";
  const musicSound = musicTab && music.soundOpen;
  const musicList = musicTab && music.listOpen;
  const deckLyrics = music.src === "own" ? ownLyrics : lyrics;
  const musicLyrics = musicTab && !musicSound && !music.listOpen && deckLyrics.open;

  // the pill grows a little to make room for the privacy dots
  const camOn = privacy.camera.length > 0;
  const micOn = privacy.mic.length > 0;
  const micOff = !!mic?.present && mic.muted;
  const compact = mode === "idle" || mode === "media" || mode === "timer" || mode === "rec";
  // the glow and the scene: at rest, then optionally through activities and the open island
  const look =
    mode === "idle" ||
    (cfg.lookWhen !== "rest" && ACTIVITY_MODES.has(mode)) ||
    (cfg.lookWhen === "always" && mode === "expanded");
  // even, like every other width, so a centred island sits on whole pixels at rest too
  const extra =
    compact && (camOn || micOn || micOff) ? even((camOn ? DOT_W : 0) + (micOn ? DOT_W : 0) + (micOff ? OFF_W : 0) + 4) : 0;
  // the window, in island units: everything inside is drawn at `scale`
  const scale = cfg.scale;
  const room = { w: ISLAND_WINDOW.width / scale, h: ISLAND_WINDOW.height / scale };
  const notch = cfg.style === "notch";
  const top = notch ? 0 : cfg.top;

  // Today grows with its forecast and reminders, up to the room the window has
  const todayH = todayHeight(todayFacts(weather, reminders.list, now, todayMore, weatherStatus.problem, countdowns.length));
  const todayShape = useMemo<Shape>(
    () => ({ w: WIDE, h: Math.min(Math.max(TODAY_MIN_H, todayH), room.h - top - BOTTOM_ROOM), r: 40 }),
    [todayH, room.h, top],
  );
  const base =
    mode === "tucked" && (hover || arming)
      ? TUCKED_HOVER
      : mode === "expanded" && tab === "capture"
        ? CAPTURE_OPEN[captureView]
      : mode === "expanded" && tab === "mixer"
        ? MIXER_OPEN
      : mode === "expanded" && tab === "toggles"
        ? TOGGLES_OPEN
      : mode === "expanded" && tab === "workbench"
        ? WORKBENCH_OPEN
      : mode === "expanded" && tab === "focus"
        ? FOCUS_OPEN
      : mode === "toast" && (toast?.actions?.length ?? 0) > 1
        ? TOAST_WIDE
      : mode === "expanded" && tab === "radio"
        ? RADIO_OPEN
      : mode === "expanded" && tab === "system"
        ? SYSTEM_OPEN
      : mode === "expanded" && tab === "today"
        ? todayShape
      : musicTab
        ? musicSound
          ? MUSIC_SOUND
          : musicLyrics
            ? music.listShown
              ? MUSIC_LYRICS
              : { ...MUSIC_LYRICS, h: MUSIC_LYRICS.h - LIST_HEADER }
            : music.listShown
              ? MUSIC_OPEN
              : MUSIC_CARD
          : sung
            ? MEDIA_LYRICS
            : SHAPES[mode];

  // once there is an answer to read, the Ask chat takes the size it was dragged to
  const askSize = useAskSize();
  const chatting = mode === "expanded" && tab === "ask" && (ask.turns.length > 0 || ask.streaming);
  const askMax: Size = { w: room.w - ISLAND_SIDE_PAD * 2, h: room.h - top - BOTTOM_ROOM };
  const chatW = even(Math.min(askSize.size.w, askMax.w) - 1);
  const chatH = Math.min(askSize.size.h, askMax.h);
  // the open music list is as tall as it was dragged to, within a little of its first size
  const listMax: Size = { w: MUSIC_LIST_MIN.w, h: Math.min(MUSIC_LIST_MAX_H, askMax.h) };
  const listH = Math.min(music.size.size.h, listMax.h);
  // with every tab laid out it is only as tall as they are, and as wide as it
  // was, so the button that opened them stays under the pointer
  const menuH =
    mode === "expanded" && tabMenu ? tabMenuHeight(tabs.filter((t) => t !== "ask" || ai).length) : 0;
  const shape = useMemo<Shape>(() => {
    const own = chatting
      ? { w: chatW, h: chatH, r: base.r }
      : musicList
        ? { w: base.w, h: listH, r: base.r }
        : { w: base.w + extra, h: base.h, r: base.r };
    return menuH ? { ...own, h: menuH } : own;
  }, [base, extra, chatting, chatW, chatH, musicList, listH, menuH]);

  // the spring follows the direction of the change
  const prevShape = useRef(shape);
  const motion = cfg.reduceMotion ? CALM : area(shape) >= area(prevShape.current) ? GROW : SETTLE;
  useEffect(() => {
    prevShape.current = shape;
  }, [shape]);

  // the notch hangs from the top edge itself, and flares into it at the corners
  const ear = notch ? earOf(shape, cfg.earSize) : 0;
  // the island and its bubble are placed as a pair on the chosen side
  const pairW = shape.w + (bubble ? BUBBLE_GAP + BUBBLE : 0);
  const x = leftOf(cfg.align, pairW, room.w);
  // the island's box, for the shape and the parts that ride its spring with it
  const box = snappedBox(cfg.align, x, shape.w, shape.h, 1 / (scale * (window.devicePixelRatio || 1)));

  /* ------------------------------------------------------ native hit area */
  const shapeRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const earsRef = useRef<HTMLDivElement>(null);
  // where a file dragged up is caught: the island as it is now and a little
  // around it, so a file carried along the top of the screen past it is left alone
  const zone = useMemo(
    () =>
      benchOn && mode !== "hidden"
        ? { x: x - DROP_MARGIN, w: shape.w + DROP_MARGIN * 2, h: (mode === "tucked" ? 0 : top) + shape.h + DROP_MARGIN }
        : null,
    [benchOn, mode, x, shape.w, shape.h, top],
  );
  useHitReport({ live, mode, shape, x, pairW, top, ear, scale, resizing, zone, shapeRef, bubbleRef });
  // glass only shows through a translucent island, and never under a tucked handle
  const glassy = live && cfg.blur && cfg.opacity < 1 && mode !== "hidden" && mode !== "tucked";
  useIslandGlass(glassy, notch, scale, shapeRef, earsRef);

  /* ---------------------------------------------------------------- render */
  const temp = useCallback(
    (c: number) => `${digits(Math.round(cfg.temperatureUnit === "F" ? c * 1.8 + 32 : c))}°`,
    [cfg.temperatureUnit],
  );

  // only built while something is going to draw the open island
  const openProps = (forTab: Tab): ExpandedProps => ({
    tab: forTab,
    tabs,
    setTab,
    onMenu: setTabMenu,
    onTuck: () => setTucked(true),
    now,
    h24: cfg.clock24h,
    track,
    lyrics,
    ownLyrics,
    musicSwitch: cfg.musicSwitch,
    wheelVolume: cfg.wheelVolume,
    calm: cfg.reduceMotion,
    radio,
    player,
    music,
    focus,
    timers,
    battery,
    system,
    net,
    weather,
    weatherStatus,
    sky,
    todayMore,
    onTodayMore: setTodayMore,
    temp,
    volume,
    privacy,
    capture: {
      view: captureView,
      setView: setCaptureView,
      cap,
      mic,
      options: cfg.capture,
      keys: cfg.captureKeys,
      now,
      onOptions,
      onFocusChange: onAskFocus,
    },
    ai,
    ask,
    askSignal,
    onAskFocus,
    onClose: closeAsk,
    onReadScreen: () => void readScreen(true),
    workbench: {
      bench,
      dropping,
      incoming,
      canAsk: tabs.includes("ask"),
      onAsk: askAboutFile,
      shotFolder: cfg.capture.shotFolder || null,
    },
    reminders: reminders.list,
    onCancelReminder: reminders.cancel,
    countdowns,
  });

  let content: ReactNode;
  let key: string = mode;
  switch (mode) {
    case "expanded":
      content = <Expanded {...openProps(tab)} />;
      break;
    case "volume":
      content = <VolumeHud v={volume.vol} />;
      break;
    case "toast":
      key = `toast-${toast!.id}`;
      // a cover usually lands a beat after its title; show it as soon as it does
      content = (
        <Toast
          a={toast!}
          onAction={onAction}
          art={
            toast!.key === PLAYER_TOAST
              ? (toast!.art ?? null)
              : toast!.icon === "track"
              ? (track.art ?? toast!.art ?? null)
              : toast!.icon === "radio"
                ? (toast!.art ?? null)
                : null
          }
          playing={toast!.icon === "radio" ? radio.state.playing : toast!.key === PLAYER_TOAST ? player.on : playing}
          tint={toast!.key === PLAYER_TOAST ? player.tint : track.tint}
        />
      );
      break;
    case "tucked":
      content = (
        <TuckHandle
          hover={hover || arming}
          tone={cap.rec.active ? REC_TONE : playerPill ? (player.tint ?? "#fff") : playing ? (track.tint ?? "#fff") : clock ? "var(--accent)" : null}
          live={cap.rec.active || playerPill || playing || !!clock}
          ping={ping}
        />
      );
      break;
    case "media":
      if (sung) key = "media-lyrics";
      // a line being sung takes the pill, whichever player is singing it
      content = sung ? (
        playerPill ? (
          <LyricCompact art={player.art} tint={player.tint} playing={player.state.playing} line={sung} />
        ) : (
          <LyricCompact art={track.art} tint={track.tint} playing={!!track.media?.playing} line={sung} />
        )
      ) : playerPill ? (
        <PlayerCompact player={player} />
      ) : radioPill ? (
        <RadioCompact radio={radio} />
      ) : (
        <MediaCompact track={track} />
      );
      break;
    case "timer":
      content = <TimerCompact clock={clock!} />;
      break;
    case "rec":
      content = <RecCompact rec={cap.rec} now={now} />;
      break;
    default:
      content = (
        <IdleCompact
          now={new Date(now)}
          h24={cfg.clock24h}
          show={cfg.idle}
          battery={battery}
          weather={weather}
          night={sky === "night" || sky === "dusk"}
          temp={temp}
        />
      );
  }

  // while dragging the chat bigger, the island follows the pointer exactly
  const transition = resizing ? "0ms linear" : `${motion.ms}ms ${motion.easing}`;
  const radius = Math.round(shape.r * cfg.roundness);
  // tucked, or as a notch, it hangs from the top edge: square on top, round underneath
  const corner = mode === "tucked" || notch ? 0 : radius;
  const lift = mode === "tucked" && !notch ? `translateY(${-top}px)` : hidden ? "translateY(-56px) scale(0.7)" : "none";
  // the spring drives the snapped box's two properties rather than left and width; see snappedBox
  const moves = `--iw ${transition}, --ia ${transition}, --ih ${transition}, transform ${transition}`;

  return (
    <div
      className="island-stage"
      data-style={notch ? "notch" : "pill"}
      data-mode={mode}
      data-tuck={tuckAnim}
      data-reduce={cfg.reduceMotion || undefined}
      data-resizing={resizing || undefined}
      style={{
        // drawn in island units and zoomed, so the hit maths stays in one space
        zoom: scale,
        width: `${100 / scale}%`,
        height: `${100 / scale}%`,
        ["--island-bg" as string]: `rgba(0, 0, 0, ${cfg.opacity})`,
      }}
    >
      {notch && (
        // The notch's black is drawn here, under the shape: its body and the
        // two concave fillets that join it to the top edge. The fillets overlap
        // the body a hair so no seam shows between them, and the opacity is
        // applied to the group as a whole, so that overlap never doubles up
        // into a darker line on a see-through island. Both ride the shape's
        // spring, so they stay glued to its corners.
        <div className="island-silhouette" aria-hidden style={{ opacity: cfg.opacity }}>
          <div
            className="island-backing"
            style={{
              top,
              ...box,
              borderRadius: `${corner}px ${corner}px ${radius}px ${radius}px`,
              transition: `${moves}, border-radius ${transition}, opacity 260ms ease`,
              transform: lift,
            }}
          />
          <div
            ref={earsRef}
            className="island-ears"
            style={{
              ...box,
              // the flared corners are as tall as the flare, on the same spring
              ["--ih" as string]: `${ear}px`,
              transition: `${moves}, opacity 260ms ease`,
              transform: lift,
            }}
          >
            <i />
            <i />
          </div>
        </div>
      )}

      <div
        ref={shapeRef}
        className="island-shape"
        style={{
          top,
          ...box,
          borderRadius: `${corner}px ${corner}px ${radius}px ${radius}px`,
          transition: `${moves}, border-radius ${transition}, opacity 260ms ease, box-shadow 400ms ease`,
          transform: lift,
        }}
        onMouseEnter={live ? undefined : () => setDomHover(true)}
        onMouseLeave={live ? undefined : () => setDomHover(false)}
        onClick={() => {
          if (tucked) setTucked(false);
          else if (!expanded) open();
        }}
        // right-click tucks it into the top edge, and brings it back
        onContextMenu={(e) => {
          e.preventDefault();
          setTucked(!tucked);
        }}
        onWheel={onWheel}
      >
        <Crossfade
          k={key}
          w={shape.w - extra}
          h={shape.h}
          full={shape.w}
          align={cfg.align}
          // each view carries its own copy of the scene, laid out at its size, so
          // the scene comes and goes with the view instead of riding the spring
          backdrop={
            <RestEffect
              // a new size (another tab) is a new scene, faded in, rather than
              // the old one's lights jumping to where the new size puts them;
              // a chat being dragged bigger keeps its scene and stretches it
              key={menuH ? "tab-menu" : chatting ? "chat" : musicList ? "music-list" : `${shape.w}x${shape.h}`}
              effect={scene}
              on={look}
              w={shape.w}
              h={shape.h}
              radius={`${corner}px ${corner}px ${radius}px ${radius}px`}
            />
          }
        >
          {content}
        </Crossfade>
        {extra > 0 && <PrivacyDots camera={camOn} mic={micOn} off={micOff} />}
        {chatting && !menuH && (
          <ResizeHandles
            size={{ w: chatW, h: chatH }}
            max={askMax}
            align={cfg.align}
            scale={scale}
            onSize={askSize.set}
            onDone={askSize.save}
            onActive={setResizing}
          />
        )}
        {musicList && !menuH && (
          <ResizeHandles
            size={{ w: shape.w, h: listH }}
            min={MUSIC_LIST_MIN}
            max={listMax}
            reset={MUSIC_LIST_DEFAULT}
            only={["s"]}
            align={cfg.align}
            scale={scale}
            onSize={music.size.set}
            onDone={music.size.save}
            onActive={setResizing}
          />
        )}
      </div>

      {cfg.glow !== "off" && (
        // a light along the island's underside; it sits beside the
        // shape rather than in it, so its bloom can spill below the clipped edge
        <div
          className="island-glow"
          data-glow={cfg.glow}
          data-on={look || undefined}
          aria-hidden
          style={{
            top,
            ...box,
            borderRadius: `${corner}px ${corner}px ${radius}px ${radius}px`,
            transition: `${moves}, border-radius ${transition}, opacity 320ms ease`,
            transform: lift,
          }}
        >
          <i />
          <b />
        </div>
      )}

      <div
        ref={bubbleRef}
        className="island-bubble"
        style={{
          top,
          // tucked in behind the island's end until it has something to show
          left: bubble ? x + shape.w + BUBBLE_GAP : x + shape.w - BUBBLE,
          transition: `left ${transition}, transform ${transition}, opacity 220ms ease`,
          opacity: bubble ? 1 : 0,
          transform: bubble ? "scale(1)" : "scale(0.4)",
        }}
        onMouseEnter={live ? undefined : () => setDomHover(true)}
        onMouseLeave={live ? undefined : () => setDomHover(false)}
        onClick={open}
      >
        {clock && <TimerBubble clock={clock} />}
      </div>

      {warming && (
        // laid out at the open size but never painted, and gone a frame later
        <div
          className="island-warm"
          aria-hidden
          inert
          style={{ width: SHAPES.expanded.w, height: SHAPES.expanded.h }}
        >
          <Expanded {...openProps(warmTab(pickTab.current() ?? tab))} />
        </div>
      )}

      {simulate && import.meta.env.DEV && (
        <DevPanel push={push} refresh={refreshActivity} simulate={simulate} nudge={volume.nudge} openAsk={openAsk} tuck={() => setTucked(!tucked)} readImage={readImage} cap={cap} drop={simulateDrop} />
      )}
    </div>
  );
}

/* ====================================================================== */

/**
 * Keeps the outgoing view for a moment so it can fade while the new one fades
 * in. Each layer is laid out at its own target size and pinned where the
 * shape is heading (see pinnedLeft), so content never reflows or moves while
 * the shape morphs around it — the shape reveals it.
 */
function Crossfade({ k, w, h, full, align, backdrop, children }: {
  k: string;
  /** the view's width: the shape's, less room for the privacy dots on its end */
  w: number;
  h: number;
  /** the whole width the shape is heading for */
  full: number;
  align: IslandAlign;
  /** drawn under the view, across the whole shape */
  backdrop?: ReactNode;
  children: ReactNode;
}) {
  type Layer = { k: string; node: ReactNode; backdrop: ReactNode; w: number; h: number; full: number };
  const [leaving, setLeaving] = useState<Layer[]>([]);
  const prev = useRef<Layer>({ k, node: children, backdrop, w, h, full });

  useLayoutEffect(() => {
    if (prev.current.k === k) return;
    const old = prev.current;
    setLeaving((l) => [...l.filter((x) => x.k !== old.k && x.k !== k), old]);
    // never cancelled: a second change right behind must not strand this layer
    setTimeout(() => setLeaving((l) => l.filter((x) => x !== old)), 160);
  }, [k]);
  useLayoutEffect(() => {
    prev.current = { k, node: children, backdrop, w, h, full };
  });

  return (
    <>
      {leaving.map((l) => (
        <div
          key={l.k}
          className="island-layer is-leaving"
          style={{ width: l.w, height: l.h, left: pinnedLeft(align, l.full) }}
          aria-hidden
        >
          {l.backdrop}
          {l.node}
        </div>
      ))}
      <div key={k} className="island-layer is-entering" style={{ width: w, height: h, left: pinnedLeft(align, full) }}>
        {backdrop}
        {children}
      </div>
    </>
  );
}

/* ====================================================================== */

/** Long enough after start-up for the feeds to have landed, so the right tab is warmed. */
const WARM_AFTER_MS = 1500;
/** Tabs that are safe to draw unseen: nothing in them takes the focus, polls or plays. */
const WARM_SAFE: ReadonlySet<Tab> = new Set(["media", "focus", "system", "today"]);
const warmTab = (t: Tab): Tab => (WARM_SAFE.has(t) ? t : "today");

/**
 * The first time the open island is drawn costs more than any time after:
 * its code runs for the first time, its styles are matched for the first
 * time and the date formats are built. Paid on the way open, that shows as a
 * stutter at the start of the spring. So once the page has settled, the open
 * island is drawn once out of sight and taken away again, and the panels that
 * load on demand are fetched. Skipped if the island has already been opened.
 */
function useWarmUp(expanded: boolean) {
  const [warming, setWarming] = useState(false);
  const done = useRef(false);
  if (expanded) done.current = true;

  useEffect(() => {
    let gone = false;
    const warm = () => {
      if (gone) return;
      preloadPanels();
      if (!done.current) setWarming(true);
    };
    // when the page has a moment to spare, but not later than a second after that
    const t = setTimeout(
      () => (typeof requestIdleCallback === "function" ? requestIdleCallback(warm, { timeout: 1000 }) : warm()),
      WARM_AFTER_MS,
    );
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, []);

  // one frame is enough: it has been laid out by then
  useEffect(() => {
    if (!warming) return;
    done.current = true;
    const f = requestAnimationFrame(() => setWarming(false));
    return () => cancelAnimationFrame(f);
  }, [warming]);

  return warming && !expanded;
}

/* ====================================================================== */

/** Turns changes in the feeds into pop-outs. */
function useActivityTriggers({ allow, push, track, battery }: {
  allow: boolean;
  push: (a: Omit<Activity, "id" | "at">) => void;
  track: ReturnType<typeof useIslandMedia>;
  battery: BatteryStats | undefined;
}) {
  // a new track — but not the first one we see, or the one already on at launch
  const lastKey = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const k = track.key;
    if (lastKey.current === undefined) {
      if (track.media) lastKey.current = k;
      return;
    }
    if (k && k !== lastKey.current && allow && track.media?.playing) {
      push({
        icon: "track",
        title: track.media.title ?? "",
        subtitle: track.media.artist ?? t("Now playing"),
        art: track.art,
      });
    }
    if (k) lastKey.current = k;
  }, [track.key, track.media, track.art, allow, push]);

  // charger in / out, and low battery once per threshold
  const lastBatt = useRef<BatteryStats | undefined>(undefined);
  useEffect(() => {
    const was = lastBatt.current;
    lastBatt.current = battery;
    if (!battery?.present || !was?.present || !allow) return;
    const pct = Math.round(battery.percent);
    if (battery.charging && !was.charging) {
      push({ icon: "charging", title: t("Charging"), subtitle: t("Power connected"), trailing: digits(`${pct}%`), tone: "#4ade80" });
    } else if (!battery.charging && was.charging) {
      push({ icon: "unplugged", title: t("On battery"), subtitle: t("Power disconnected"), trailing: digits(`${pct}%`), tone: "#e5e7eb" });
    } else if (!battery.charging) {
      for (const at of [20, 10, 5]) {
        if (was.percent > at && battery.percent <= at) {
          push({ icon: "battery", title: t("Battery low"), subtitle: t("Plug in soon"), trailing: digits(`${pct}%`), tone: "#f87171" });
          break;
        }
      }
    }
  }, [battery, allow, push]);
}

/** A pop-out when the radio starts a new song, with the station's icon. */
function useRadioTriggers({ allow, push, radio }: {
  allow: boolean;
  push: (a: Omit<Activity, "id" | "at">) => void;
  radio: RadioRemote;
}) {
  const { nowTitle, playing, station } = radio.state;
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!playing || !nowTitle || !station) return;
    const k = `${station.id}\u001f${nowTitle}`;
    if (k === last.current) return;
    last.current = k;
    if (allow) push({ icon: "radio", title: nowTitle, subtitle: station.name, art: radio.art });
  }, [nowTitle, playing, station, allow, push, radio.art]);
}

/** The pop-out for Widgeto's own player, told apart from a system track's by its key. */
const PLAYER_TOAST = "player";

/** A pop-out when the island's own player moves on to a new song, with its cover. */
function usePlayerTriggers({ allow, push, player }: {
  allow: boolean;
  push: (a: Omit<Activity, "id" | "at">) => void;
  player: PlayerRemote;
}) {
  const song = player.state.current;
  const playing = player.state.playing;
  const last = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    // the song already loaded at launch is not news
    if (last.current === undefined) {
      last.current = song?.id ?? null;
      return;
    }
    if (!song || !playing || song.id === last.current) return;
    last.current = song.id;
    if (allow) {
      push({
        icon: "track",
        key: PLAYER_TOAST,
        title: song.title,
        subtitle: song.artist ?? t("Now playing"),
        art: player.art,
      });
    }
  }, [song, playing, allow, push, player.art]);
}

/**
 * Pop-outs for things the native watcher sees: an app starting to use the
 * microphone or camera, and Caps Lock. The first reading is the baseline, so
 * a call already running when the app starts does not announce itself.
 */
function usePresenceTriggers({ allow, push, privacy, caps, mic }: {
  allow: boolean;
  push: (a: Omit<Activity, "id" | "at">) => void;
  privacy: Privacy;
  caps: boolean | undefined;
  mic: Mic | undefined;
}) {
  const lastMic = useRef<Mic | undefined>(undefined);
  useEffect(() => {
    const was = lastMic.current;
    lastMic.current = mic;
    // plugging one in or out is no change of mind
    if (!was?.present || !mic?.present || was.muted === mic.muted || !allow) return;
    push(
      mic.muted
        ? { icon: "micoff", title: t("Microphone off"), subtitle: t("Every microphone is muted"), tone: "#f87171", ms: 1800 }
        : { icon: "mic", title: t("Microphone on"), subtitle: t("It can be heard again"), tone: "#4ade80", ms: 1800 },
    );
  }, [mic, allow, push]);

  const lastPrivacy = useRef<Privacy | null>(null);
  useEffect(() => {
    const was = lastPrivacy.current;
    lastPrivacy.current = privacy;
    if (!was || !allow) return;
    const fresh = (now: string[], then: string[]) => now.filter((a) => !then.includes(a));
    const cam = fresh(privacy.camera, was.camera);
    const mic = fresh(privacy.mic, was.mic);
    if (cam.length) {
      push({ icon: "camera", title: cam.join(", "), subtitle: t("Camera is on"), tone: CAMERA_TONE, ms: 2600 });
    } else if (mic.length) {
      push({ icon: "mic", title: mic.join(", "), subtitle: t("Microphone is on"), tone: MIC_TONE, ms: 2600 });
    }
  }, [privacy, allow, push]);

  const lastCaps = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    const was = lastCaps.current;
    lastCaps.current = caps;
    if (was === undefined || caps === undefined || was === caps || !allow) return;
    push({
      icon: "caps",
      title: caps ? t("Caps Lock on") : t("Caps Lock off"),
      subtitle: t("Keyboard"),
      tone: caps ? "#fff" : "rgba(255,255,255,0.5)",
      ms: 1300,
    });
  }, [caps, allow, push]);
}

/* ====================================================================== */

/**
 * Tells the native watcher where the island is, so the window passes clicks
 * through everywhere else. Reports the union of where the shape is now and
 * where it is heading, extended to the very top of the screen so throwing the
 * pointer at the top edge counts. The page is zoomed, so island units are
 * turned into window pixels on the way out. While the chat is being dragged
 * bigger the whole window counts, so the drag never falls through.
 */
function useHitReport({ live, mode, shape, x, pairW, top, ear, scale, resizing, zone, shapeRef, bubbleRef }: {
  live: boolean;
  mode: Mode;
  shape: Shape;
  /** left of the island, in island units */
  x: number;
  /** the island plus its bubble, in island units */
  pairW: number;
  top: number;
  ear: number;
  scale: number;
  resizing: boolean;
  /** where a dragged file is caught, in island units from the top edge; null while the workbench is off */
  zone: { x: number; w: number; h: number } | null;
  shapeRef: React.RefObject<HTMLDivElement | null>;
  bubbleRef: React.RefObject<HTMLDivElement | null>;
}) {
  const last = useRef("");
  const frame = useRef(0);

  const report = useMemo(
    () => () => {
      if (!live) return;
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        let rect: { x: number; y: number; w: number; h: number } | null = null;
        if (resizing) {
          rect = { x: 0, y: 0, w: ISLAND_WINDOW.width, h: ISLAND_WINDOW.height };
        } else if (mode !== "hidden") {
          const tuck = mode === "tucked";
          let x0 = (x - ear) * scale;
          let x1 = (x + pairW + ear) * scale;
          let y1 = ((tuck ? 0 : top) + shape.h) * scale;
          for (const el of [shapeRef.current, bubbleRef.current]) {
            const r = el?.getBoundingClientRect();
            if (!r || r.width === 0 || el?.style.opacity === "0") continue;
            x0 = Math.min(x0, r.left);
            x1 = Math.max(x1, r.right);
            y1 = Math.max(y1, r.bottom);
          }
          // the handle is thin; give the pointer a little more to land on
          const pad = tuck ? 6 : 4;
          rect = { x: Math.round(x0 - pad), y: 0, w: Math.round(x1 - x0 + pad * 2), h: Math.round(y1 + pad) };
        }
        const drop = zone && {
          x: Math.round(zone.x * scale),
          y: 0,
          w: Math.round(zone.w * scale),
          h: Math.round(zone.h * scale),
        };
        const sig = JSON.stringify([rect, drop]);
        if (sig === last.current) return;
        last.current = sig;
        void invoke("island_hit", { rect, zone: drop }).catch(() => {});
      });
    },
    [live, mode, shape, x, pairW, top, ear, scale, resizing, zone, shapeRef, bubbleRef],
  );

  useEffect(() => {
    report();
    const el = shapeRef.current;
    if (!el || !live) return;
    // follow the shape through its spring so the hit area never lags behind
    const ro = new ResizeObserver(report);
    ro.observe(el);
    // a move with no change of size (sliding into the top edge) ends here
    el.addEventListener("transitionend", report);
    el.addEventListener("animationend", report);
    return () => {
      ro.disconnect();
      el.removeEventListener("transitionend", report);
      el.removeEventListener("animationend", report);
    };
  }, [report, shapeRef, live]);
}

/* ====================================================================== */

/**
 * Frosted glass behind the island. A transparent webview cannot blur the
 * desktop itself, so the compositor lays the blur behind the window, clipped
 * to the outline sent from here (see `glass.rs`). The shape morphs on a CSS
 * spring inside a window that never resizes, so the outline is re-sent every
 * frame it moves.
 */
function useIslandGlass(
  on: boolean,
  notch: boolean,
  /** the stage's zoom: the outline is measured zoomed, the radius is not */
  scale: number,
  shapeRef: React.RefObject<HTMLDivElement | null>,
  /** the notch's flared corners, which the glass has to reach under too */
  earsRef: React.RefObject<HTMLDivElement | null>,
) {
  const last = useRef("");
  useEffect(() => {
    if (!on) {
      if (last.current !== "off") {
        last.current = "off";
        void invoke("island_glass", { area: null }).catch(() => {});
      }
      return;
    }
    const el = shapeRef.current;
    if (!el) return;
    let frame = 0;
    const tick = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const radius = parseFloat(getComputedStyle(el).borderBottomLeftRadius) * scale || 0;
      const area = {
        x: Math.round(r.left * 10) / 10,
        y: Math.round(r.top * 10) / 10,
        w: Math.round(r.width * 10) / 10,
        h: Math.round(r.height * 10) / 10,
        r: Math.round(radius * 10) / 10,
        squareTop: notch,
        // the corners ride their own copy of the spring, so read them as they are now
        ear: notch ? Math.round((earsRef.current?.getBoundingClientRect().height ?? 0) * 10) / 10 : 0,
      };
      const sig = JSON.stringify(area);
      if (sig !== last.current) {
        last.current = sig;
        void invoke("island_glass", { area }).catch(() => {});
      }
      // keep following while the spring is still moving it
      if (el.getAnimations().length > 0) frame = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    kick();
    const ro = new ResizeObserver(kick);
    ro.observe(el);
    el.addEventListener("transitionrun", kick);
    el.addEventListener("transitionend", kick);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      el.removeEventListener("transitionrun", kick);
      el.removeEventListener("transitionend", kick);
    };
  }, [on, notch, scale, shapeRef, earsRef]);

  // take it away with the window
  useEffect(() => () => void invoke("island_glass", { area: null }).catch(() => {}), []);
}

const CLIP_TONE = "#38bdf8";
const CLIP_MS = 2200;
/** One with a button needs time to be reached. */
const ACTION_MS = 5000;

/** A copy, as a pop-out: a peek at what was copied, never more than a line. */
function clipActivity(c: Clip, readImage: () => void): Omit<Activity, "id" | "at"> {
  const base = { icon: "copy" as const, tone: CLIP_TONE, ms: CLIP_MS };
  switch (c.kind) {
    case "files":
      return {
        ...base,
        title: c.text ?? t("Files"),
        subtitle: c.count > 1 ? t("Copied {n} files", { n: c.count }) : t("Copied file"),
        trailing: c.count > 1 ? `+${c.count - 1}` : undefined,
      };
    case "image":
      return {
        ...base,
        title: t("Image"),
        subtitle: c.width && c.height ? `${t("Copied")} · ${digits(`${c.width}×${c.height}`)}` : t("Copied"),
        actions: [{ icon: "text", label: t("Copy text"), run: readImage }],
        ms: ACTION_MS,
      };
    case "link":
      return { ...base, title: (c.text ?? "").replace(/^https?:\/\/(www\.)?/, ""), subtitle: t("Copied link") };
    case "text":
      return {
        ...base,
        title: c.text || t("Text"),
        subtitle: c.count > 90 ? t("Copied · {n} characters", { n: fmtNumber(c.count) }) : t("Copied"),
      };
    default:
      return { ...base, title: t("Copied to clipboard"), subtitle: t("Contents hidden") };
  }
}

const EXTERNAL_TONE = { running: "var(--accent)", done: "#4ade80", failed: "#f87171", info: "#a78bff" } as const;

/** A notice from a script or another app, as a pop-out. */
function externalActivity(n: External, key: string): Omit<Activity, "id" | "at"> {
  const state = n.state ?? "info";
  const said = n.from && n.body ? `${n.from} · ${n.body}` : (n.body ?? n.from ?? t("From a script"));
  return {
    icon: state,
    key,
    title: n.title,
    subtitle: said,
    tone: EXTERNAL_TONE[state],
    progress: n.progress ?? undefined,
    trailing: n.progress != null ? digits(`${Math.round(n.progress)}%`) : undefined,
    // updates keep a running one up; the end of something deserves a look
    ms: state === "running" ? 6000 : state === "info" ? 4500 : 5500,
  };
}

const REMINDER_TONE = "#fbbf24";
const BT_TONE = "#60a5fa";
const LOW_TONE = "#f87171";

/** A Bluetooth device connecting, leaving or running low, as a pop-out. */
function btActivity({ what, device: d }: BtChange): Omit<Activity, "id" | "at"> & { key: string } {
  const icon = d.kind === "other" ? "bluetooth" : d.kind;
  const level = d.battery != null ? digits(`${d.battery}%`) : undefined;
  if (what === "low") {
    return { icon, key: `bt-low:${d.id}`, title: d.name, subtitle: t("Battery low · charge it soon"), trailing: level, tone: LOW_TONE, ms: 5000 };
  }
  if (what === "disconnected") {
    return { icon, key: `bt:${d.id}`, title: d.name, subtitle: t("Disconnected"), tone: "#9ca3af", quiet: true };
  }
  const low = d.battery != null && d.battery <= 20;
  return { icon, key: `bt:${d.id}`, title: d.name, subtitle: t("Connected"), trailing: level, tone: low ? LOW_TONE : BT_TONE };
}

const TEXT_TONE = "#34d399";
const TROUBLE_TONE = "#fbbf24";

/** Why no text came back, by the word the native side uses for it. */
const READ_TROUBLE = {
  empty: ["No text found", "Try a larger or sharper area"],
  "no-image": ["The image is gone", "Something else was copied since"],
  "no-language": ["No language to read in", "Add one in Windows Settings → Language"],
  failed: ["Couldn’t read that", "Try once more"],
} as const;

/** Ask the native side to read some text, and put the outcome in a pop-out; null when the user backed out. */
async function readText(
  cmd: "ocr_pick" | "ocr_clipboard",
  args?: Record<string, unknown>,
): Promise<Omit<Activity, "id" | "at"> | null> {
  try {
    const found: FoundText | null = isTauri()
      ? await invoke<FoundText | null>(cmd, args)
      : { preview: "Meet at the corner café at 6, bring the tickets", count: 48 };
    if (!found) return null;
    return {
      icon: "text",
      title: found.preview,
      subtitle: found.count > 90 ? t("Text copied · {n} characters", { n: fmtNumber(found.count) }) : t("Text copied"),
      tone: TEXT_TONE,
    };
  } catch (why) {
    const [title, subtitle] = READ_TROUBLE[why as keyof typeof READ_TROUBLE] ?? READ_TROUBLE.failed;
    return { icon: "text", title: t(title), subtitle: t(subtitle), tone: TROUBLE_TONE, trailing: "!" };
  }
}

/** Browser-only: fire each kind of pop-out to look at it. */
function DevPanel({ push, refresh, simulate, nudge, openAsk, tuck, readImage, cap, drop }: {
  cap: CaptureCtl;
  /** pretend files are dragged over the island, then dropped */
  drop: () => void;
  push: (a: Omit<Activity, "id" | "at">) => void;
  refresh: (a: Omit<Activity, "id" | "at"> & { key: string }) => void;
  readImage: () => void;
  simulate: Simulate;
  nudge: (d: number) => void;
  openAsk: () => void;
  tuck: () => void;
}) {
  const fire: Record<string, Omit<Activity, "id" | "at">> = {
    track: { icon: "track", title: "Sunset", subtitle: "The Midnight", art: null },
    charging: { icon: "charging", title: "Charging", subtitle: "Power connected", trailing: "64%", tone: "#4ade80" },
    low: { icon: "battery", title: "Battery low", subtitle: "Plug in soon", trailing: "10%", tone: "#f87171" },
    focus: { icon: "focus", title: "Focus session done", subtitle: "Time for a break", tone: "var(--accent)" },
    note: { icon: "note", title: "Call the bank about the card", subtitle: "Saved to Notes", tone: "#fbbf24" },
    update: { icon: "update", title: "Widgeto 0.2.0 is ready", subtitle: "Open Widgeto from the tray to install", trailing: "New", tone: "#a78bff", ms: 7000 },
    copy: clipActivity({ kind: "text", text: "Meet at the corner café at 6, bring the tickets", count: 48, width: 0, height: 0 }, readImage),
    files: clipActivity({ kind: "files", text: "Quarterly report.pdf", count: 3, width: 0, height: 0 }, readImage),
    image: clipActivity({ kind: "image", text: null, count: 0, width: 1920, height: 1080 }, readImage),
    micoff: { icon: "micoff", title: "Microphone off", subtitle: "Every microphone is muted", tone: "#f87171" },
    done: externalActivity({ id: null, title: "Tests passed", body: "212 passed in 41 s", from: "npm", progress: null, state: "done" }, "ext#done"),
    failed: externalActivity({ id: null, title: "Deploy failed", body: "step 3 of 5", from: "CI", progress: null, state: "failed" }, "ext#failed"),
    btlow: btActivity({ what: "low", device: { id: "dev", name: "Liberty 4 NC", kind: "headphones", battery: 10 } }),
    btoff: btActivity({ what: "disconnected", device: { id: "dev", name: "Liberty 4 NC", kind: "headphones", battery: 62 } }),
    claude: externalActivity({ id: null, title: "Waiting for your approval", body: null, from: "Claude Code", progress: null, state: null }, "ext#claude"),
  };
  // a build streaming its progress, then finishing, all as one pop-out
  const build = () => {
    let p = 0;
    const step = () => {
      p += 20;
      const done = p >= 100;
      push(externalActivity({ id: "build", title: done ? "Build finished" : "Building", body: null, from: "cargo", progress: done ? null : p, state: done ? "done" : "running" }, "ext:build"));
      if (!done) setTimeout(step, 700);
    };
    step();
  };
  return (
    <div className="island-dev">
      {Object.entries(fire).map(([k, a]) => (
        <button key={k} onClick={() => push(a)}>
          {k}
        </button>
      ))}
      <button onClick={build}>build</button>
      <button
        onClick={() => {
          // connects, then the battery turns up a moment later and fills it in
          const d = { id: "dev", name: "Liberty 4 NC", kind: "headphones" as const, battery: null };
          push(btActivity({ what: "connected", device: d }));
          setTimeout(() => refresh(btActivity({ what: "battery", device: { ...d, battery: 62 } })), 1200);
        }}
      >
        bt
      </button>
      <button onClick={() => void cap.shot("area", false)}>shot</button>
      <button onClick={() => void cap.colour(false)}>colour</button>
      <button onClick={() => cap.toggle("voice", "area", false)}>rec</button>
      <button onClick={() => simulate.setMic((m) => ({ present: true, muted: !m?.muted }))}>mic</button>
      <button onClick={() => nudge(0.06)}>vol+</button>
      <button onClick={() => simulate.setVolume((v) => v && { ...v, level: Math.max(0, v.level - 0.06) })}>
        keys-
      </button>
      <button
        onClick={() =>
          simulate.setPrivacy((p) => (p.mic.length ? { mic: [], camera: [] } : { mic: ["Zoom"], camera: ["Zoom"] }))
        }
      >
        zoom
      </button>
      <button onClick={() => simulate.setCaps((c) => !c)}>caps</button>
      <button onClick={openAsk}>ask</button>
      <button onClick={tuck}>tuck</button>
      <button onClick={drop}>drop</button>
      <button onClick={() => simulate.setCfg((c) => ({ ...c, style: c.style === "notch" ? "pill" : "notch" }))}>
        shape
      </button>
    </div>
  );
}
