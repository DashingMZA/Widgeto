import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { MotionConfig, animate, motion, useMotionValue } from "motion/react";
import { Folder, Globe, Search, Terminal, Wifi, Volume2, BatteryCharging } from "lucide-react";
import { Widget, type Kind } from "../widgets";
import { Island, useIsland, type IslandApi } from "./Island";
import { LogoMark } from "./Logo";
import { pad, useNow } from "../lib/hooks";
import { useCoarsePointer, useLive } from "../lib/live";

/** The mock is laid out on a fixed screen and scaled to fit: a wide desktop, or a taller one on phones. */
const T = 150;
const GAP = 14;
const BAR = 48;
const TOP = 66;

interface Screen {
  W: number;
  H: number;
  M: number;
  layout: { kind: Kind; x: number; y: number }[];
}

const at = (M: number, col: number, row: number) => ({ x: M + col * (T + GAP), y: TOP + row * (T + GAP) });

const WIDE: Screen = (() => {
  const W = 1200;
  const M = 22;
  const right = (col: number, row: number) => ({ x: W - M - T - col * (T + GAP), y: TOP + row * (T + GAP) });
  return {
    W,
    H: 675,
    M,
    layout: [
      { kind: "clock", ...at(M, 0, 0) },
      { kind: "weather", ...at(M, 1, 0) },
      { kind: "system", ...at(M, 0, 1) },
      { kind: "calendar", ...at(M, 1, 1) },
      { kind: "markets", ...right(1, 0) },
      { kind: "music", ...right(0, 0) },
      { kind: "notes", ...right(1, 1) },
      { kind: "pet", ...right(0, 1) },
      { kind: "pomodoro", ...right(0, 2) },
    ],
  };
})();

const TALL: Screen = (() => {
  const W = 560;
  const M = (W - 3 * T - 2 * GAP) / 2;
  const kinds: Kind[] = ["clock", "weather", "music", "system", "calendar", "pet", "markets", "notes", "pomodoro"];
  return {
    W,
    H: TOP + 3 * (T + GAP) - GAP + 28 + BAR,
    M,
    layout: kinds.map((kind, i) => ({ kind, ...at(M, i % 3, Math.floor(i / 3)) })),
  };
})();

export function Wallpaper({ className = "" }: { className?: string }) {
  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      <div className="wallpaper absolute inset-0" />
      <div className="grain absolute inset-0" />
    </div>
  );
}

function Taskbar() {
  const now = useNow(10_000);
  return (
    <div
      className="absolute inset-x-0 bottom-0 flex items-center justify-center border-t border-white/10 bg-[#0c0a1a]/80"
      style={{ height: BAR }}
    >
      <div className="flex items-center gap-1.5">
        {[Search, Globe, Folder, Terminal].map((Icon, i) => (
          <span key={i} className="grid size-9 place-items-center rounded-md text-white/85 hover:bg-white/10">
            <Icon size={17} />
          </span>
        ))}
        <span className="grid size-9 place-items-center rounded-md bg-white/10">
          <LogoMark size={20} />
        </span>
      </div>
      <div className="absolute right-4 flex items-center gap-3 text-white/85">
        <Wifi size={14} />
        <Volume2 size={14} />
        <BatteryCharging size={15} />
        <div className="text-right text-[11px] leading-tight tabular-nums">
          <div>
            {pad(now.getHours())}:{pad(now.getMinutes())}
          </div>
          <div className="text-white/60">{now.toLocaleDateString("en-GB")}</div>
        </div>
      </div>
    </div>
  );
}

/** A widget you can pick up and drop; near an edge it docks itself to the margin. */
function DraggableTile({
  kind,
  x,
  y,
  screen,
  stage,
  z,
  draggable,
  onLift,
}: {
  kind: Kind;
  x: number;
  y: number;
  screen: Screen;
  stage: RefObject<HTMLDivElement | null>;
  z: number;
  draggable: boolean;
  onLift: () => void;
}) {
  const { W, H, M } = screen;
  const dx = useMotionValue(0);
  const dy = useMotionValue(0);
  const [dragging, setDragging] = useState(false);

  const settle = () => {
    setDragging(false);
    let fx = x + dx.get();
    let fy = y + dy.get();
    const SNAP = 44;
    if (fx < M + SNAP) fx = M;
    if (fx > W - M - T - SNAP) fx = W - M - T;
    if (fy < TOP + SNAP) fy = TOP;
    if (fy > H - BAR - M - T - SNAP) fy = H - BAR - M - T;
    const spring = { type: "spring", stiffness: 520, damping: 34 } as const;
    animate(dx, fx - x, spring);
    animate(dy, fy - y, spring);
  };

  return (
    <motion.div
      className={draggable ? "absolute cursor-grab active:cursor-grabbing" : "absolute"}
      style={{ left: x, top: y, x: dx, y: dy, zIndex: z }}
      drag={draggable}
      dragConstraints={stage}
      dragElastic={0.04}
      dragMomentum={false}
      onDragStart={() => {
        setDragging(true);
        onLift();
      }}
      onDragEnd={settle}
      animate={{ scale: dragging ? 1.04 : 1 }}
      transition={{ type: "spring", stiffness: 400, damping: 28 }}
    >
      <div
        className="rounded-[30px] transition-shadow duration-300"
        style={{ boxShadow: dragging ? "0 30px 60px -18px rgba(0,0,0,0.75)" : "0 14px 30px -16px rgba(0,0,0,0.6)" }}
      >
        <Widget kind={kind} size={T} />
      </div>
    </motion.div>
  );
}

/** Steps the island through a few of its states while nobody is touching it. */
function useAutoplay(api: IslandApi, enabled: boolean) {
  const { s, set, toast, nudgeVolume } = api;
  const busy = s.expanded;
  useEffect(() => {
    if (!enabled || busy) return;
    const steps: [number, () => void][] = [
      [2200, () => toast("track")],
      [6000, () => nudgeVolume(6)],
      [6450, () => nudgeVolume(6)],
      [6900, () => nudgeVolume(6)],
      [9200, () => set({ base: "timer" })],
      [12200, () => toast("charging")],
      [16400, () => set({ base: "idle" })],
      [19200, () => toast("note")],
      [23400, () => set({ base: "media", level: 62 })],
    ];
    const timers = steps.map(([ms, fn]) => setTimeout(fn, ms));
    const loop = setTimeout(() => set({ base: "media" }), 26000);
    const again = setInterval(() => {
      steps.forEach(([ms, fn]) => timers.push(setTimeout(fn, ms)));
    }, 26000);
    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(loop);
      clearInterval(again);
    };
    // restart the loop whenever the panel closes again
  }, [enabled, busy, set, toast, nudgeVolume]);
}

export function DesktopMock({ children }: { children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(WIDE.W);
  const screen = width < 640 ? TALL : WIDE;
  const scale = width / screen.W;
  const [order, setOrder] = useState<Kind[]>(WIDE.layout.map((l) => l.kind));
  const api = useIsland({ base: "media" });
  const live = useLive();
  // on touch screens a drag would fight the page scroll, so tiles stay put there
  const draggable = !useCoarsePointer();
  useAutoplay(api, live);

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={host} className="relative w-full" style={{ height: screen.H * scale }}>
      <MotionConfig transformPagePoint={(p) => ({ x: p.x / scale, y: p.y / scale })}>
        <div
          ref={stage}
          className="absolute top-0 left-0 overflow-hidden rounded-[22px] ring-1 ring-white/12"
          style={{ width: screen.W, height: screen.H, transform: `scale(${scale})`, transformOrigin: "0 0" }}
        >
          <Wallpaper />
          {screen.layout.map((l) => (
            <DraggableTile
              key={`${screen.W}-${l.kind}`}
              {...l}
              screen={screen}
              stage={stage}
              draggable={draggable}
              z={10 + order.indexOf(l.kind)}
              onLift={() => setOrder((o) => [...o.filter((k) => k !== l.kind), l.kind])}
            />
          ))}
          <div className="absolute top-2 left-1/2 z-40 -translate-x-1/2">
            <Island api={api} />
          </div>
          <Taskbar />
          {children}
        </div>
      </MotionConfig>
    </div>
  );
}
