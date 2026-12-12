import { useEffect, useRef, useState } from "react";
import { Pad } from "../ui";
import { useWidgetConfig } from "../prefs";
import { useLocal } from "../lib/hooks";
import { usePageVisible } from "../lib/visibility";
import { bySize, isSm } from "../lib/scale";
import type { WidgetBodyProps } from "./props";
import { useT } from "../i18n";
import { PetArt, type PetPose } from "@/shared/pet/PetArt";

type Mood = "idle" | "curious" | "happy" | "excited" | "sleepy" | "asleep";

const SLEEPY_AFTER = 45_000;
const ASLEEP_AFTER = 75_000;

interface Puff {
  id: number;
  x: number;
  drift: number;
  glyph: string;
}

const STATUS = {
  asleep: "zzz…",
  sleepy: "sleepy",
  excited: "so happy!!",
  happy: "happy!",
  curious: "hi there",
  idle: "hanging out",
} as const satisfies Record<Mood, string>;

/**
 * A small resident creature. It breathes and blinks on its own, tracks the
 * cursor when you hover, bounces and throws hearts when petted, gets excited
 * on a quick flurry of pets, and lies down to sleep if left alone — waking the
 * moment you touch it. The animals themselves are drawn in PetArt.
 *
 * The motion is CSS keyframes, so the browser composites it; the two timers
 * below only drive state changes, and both stop while the tile is covered —
 * nobody is watching a hidden pet blink.
 */
export default function PetWidget({ size }: WidgetBodyProps) {
  const t = useT();
  const cfg = useWidgetConfig("pet");
  const { species } = cfg;
  const visible = usePageVisible();

  const [mood, setMood] = useState<Mood>("idle");
  const [blink, setBlink] = useState(false);
  const [puffs, setPuffs] = useState<Puff[]>([]);
  const [bounce, setBounce] = useState(0);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [pets, setPets] = useLocal("widgeto.pet.pets", 0);

  const lastTouch = useRef(Date.now());
  const recent = useRef<number[]>([]);
  const hostRef = useRef<HTMLDivElement>(null);
  const puffId = useRef(0);
  /** every timer this widget has in flight, so unmount can cancel all of them */
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const live = timers.current;
    return () => {
      live.forEach(clearTimeout);
      live.clear();
    };
  }, []);

  /** setTimeout that cannot outlive the widget. */
  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
    return t;
  };

  /* ---------------------------------------------------------- blinking -- */
  useEffect(() => {
    if (!visible) return;
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      // irregular blinks read as alive; a metronome does not
      t = setTimeout(
        () => {
          setBlink(true);
          later(() => setBlink(false), 130);
          loop();
        },
        2200 + Math.random() * 3600,
      );
    };
    loop();
    return () => clearTimeout(t);
  }, [visible]);

  /* ------------------------------------------------- idle glances + doze */
  useEffect(() => {
    if (!visible) return;
    const t = setInterval(() => {
      const quiet = Date.now() - lastTouch.current;
      setMood((m) => {
        if (m === "happy" || m === "excited" || m === "curious") return m;
        if (quiet > ASLEEP_AFTER) return "asleep";
        if (quiet > SLEEPY_AFTER) return "sleepy";
        return "idle";
      });
      setLook((l) =>
        Date.now() - lastTouch.current > 4000 && Math.random() > 0.55
          ? { x: (Math.random() - 0.5) * 3.4, y: (Math.random() - 0.5) * 1.8 }
          : l,
      );
    }, 2500);
    return () => clearInterval(t);
  }, [visible]);

  const onMove = (e: React.PointerEvent) => {
    const el = hostRef.current;
    if (!el) return;
    lastTouch.current = Date.now();
    const r = el.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    setLook({ x: Math.max(-1, Math.min(1, dx)) * 4, y: Math.max(-1, Math.min(1, dy)) * 2.6 });
    setMood((m) => (m === "happy" || m === "excited" ? m : "curious"));
  };

  const pet = () => {
    lastTouch.current = Date.now();
    setPets((n) => n + 1);
    setBounce((b) => b + 1);

    // three pets inside four seconds and it gets properly excited
    const now = Date.now();
    recent.current = [...recent.current, now].filter((t) => now - t < 4000);
    const excited = recent.current.length >= 3;
    setMood(excited ? "excited" : "happy");

    const glyphs = excited ? ["♥", "✦", "★"] : ["♥"];
    const burst = Array.from({ length: excited ? 5 : 3 }, () => ({
      id: puffId.current++,
      x: 26 + Math.random() * 48,
      drift: (Math.random() - 0.5) * 30,
      glyph: glyphs[Math.floor(Math.random() * glyphs.length)],
    }));
    setPuffs((h) => [...h, ...burst]);
    later(() => setPuffs((h) => h.filter((x) => !burst.some((b) => b.id === x.id))), 1100);
    later(() => setMood((m) => (m === "happy" || m === "excited" ? "idle" : m)), 1600);
  };

  const asleep = mood === "asleep";
  const sleepy = mood === "sleepy" || asleep;
  const eyesShut = blink || asleep;
  const glad = mood === "happy" || mood === "excited";
  const small = isSm(size);
  const pose: PetPose = {
    eyes: eyesShut ? "shut" : glad ? "glad" : "open",
    mouth: glad ? "glad" : sleepy ? "flat" : "calm",
    look,
    perked: mood === "curious" || glad,
    asleep,
    tail: glad ? "fast" : sleepy ? "still" : "slow",
  };

  return (
    <Pad size={size} className="items-center justify-between">
      <div
        ref={hostRef}
        data-nodrag
        onPointerMove={onMove}
        onPointerLeave={() => {
          setLook({ x: 0, y: 0 });
          setMood((m) => (glad ? m : "idle"));
        }}
        onClick={pet}
        className="relative flex w-full flex-1 cursor-pointer items-center justify-center"
        title={t("Pet {name}", { name: cfg.name })}
      >
        {puffs.map((p) => (
          <span
            key={p.id}
            className="pointer-events-none absolute text-[13px]"
            style={{
              left: `${p.x}%`,
              bottom: "52%",
              color: "#f76c9b",
              // @ts-expect-error custom property consumed by the keyframes
              "--drift": `${p.drift}px`,
              animation: "pet-heart 1.1s ease-out forwards",
            }}
          >
            {p.glyph}
          </span>
        ))}

        {asleep && (
          <span
            className="dim pointer-events-none absolute text-[12px] font-bold"
            style={{ left: "68%", bottom: "62%", animation: "pet-zzz 2.592s steps(12) infinite" }}
          >
            z
          </span>
        )}

        <svg
          viewBox="0 0 100 100"
          className="h-full w-full overflow-visible"
          style={{
            maxHeight: bySize(size, 102, 140, 200),
            transformOrigin: "50% 92%",
            animation: asleep
              ? "pet-breathe-slow 4.608s steps(8) infinite"
              : "pet-breathe 2.88s steps(5) infinite",
          }}
        >
          <g
            key={bounce}
            style={{
              transformOrigin: "50% 92%",
              animation: bounce ? "pet-bounce 620ms cubic-bezier(0.2,1.4,0.4,1)" : undefined,
            }}
          >
            <PetArt species={species} hue={cfg.hue} pose={pose} />
          </g>
        </svg>
      </div>

      <div className="flex w-full items-baseline justify-between">
        <span dir="auto" className="truncate text-[12px] font-bold tracking-tight">{cfg.name}</span>
        <span className="dim shrink-0 text-[10px] font-semibold">{t(STATUS[mood])}</span>
      </div>
      {!small && (
        <div className="dimmer w-full text-[9.5px] font-semibold tabular-nums">
          {pets === 1 ? t("{n} pet", { n: pets }) : t("{n} pets", { n: pets })}
        </div>
      )}
    </Pad>
  );
}
