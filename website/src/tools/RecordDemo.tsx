import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Mic, Monitor, MousePointer2, Pause, Play, Square, Volume2 } from "lucide-react";
import clsx from "clsx";
import { useInterval } from "../lib/live";
import { pad } from "../lib/hooks";
import { Wallpaper } from "../components/DesktopMock";

type Mode = "screen" | "voice";
type Phase = "ready" | "count" | "rec" | "paused" | "saved";

const mmss = (n: number) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;

function Toggle({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={clsx(
        "flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors",
        on ? "bg-white/[0.12] text-white ring-1 ring-white/20" : "bg-white/[0.03] text-ink-400 ring-1 ring-white/[0.06]",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

export function RecordDemo() {
  const [mode, setMode] = useState<Mode>("screen");
  const [phase, setPhase] = useState<Phase>("rec");
  const [secs, setSecs] = useState(7);
  const [count, setCount] = useState(3);
  const [opts, setOpts] = useState({ fps60: true, pointer: true, pc: true, mic: false, wav: false });
  const [wave, setWave] = useState(() => Array.from({ length: 48 }, () => 0.15));

  useInterval(() => {
    if (phase === "count") {
      if (count <= 1) {
        setPhase("rec");
        setSecs(0);
      } else setCount((c) => c - 1);
    }
    if (phase === "rec") setSecs((s) => s + 1);
  }, phase === "count" || phase === "rec" ? 1000 : null);
  useInterval(
    () => setWave((w) => [...w.slice(1), phase === "rec" ? 0.12 + Math.random() * (Math.random() > 0.3 ? 0.85 : 0.25) : 0.06]),
    mode === "voice" ? 110 : null,
  );

  const start = () => {
    if (mode === "screen") {
      setCount(3);
      setPhase("count");
    } else {
      setSecs(0);
      setPhase("rec");
    }
  };
  const flip = (k: keyof typeof opts) => setOpts((o) => ({ ...o, [k]: !o[k] }));
  const going = phase === "rec" || phase === "paused";

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex items-center gap-1 self-start rounded-full bg-white/[0.05] p-1 ring-1 ring-white/10">
        {(["screen", "voice"] as const).map((m) => (
          <button
            key={m}
            onClick={() => {
              setMode(m);
              setPhase("ready");
              setSecs(0);
            }}
            className={clsx(
              "flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold transition-colors",
              mode === m ? "bg-white text-black" : "text-ink-300 hover:text-white",
            )}
          >
            {m === "screen" ? <Monitor size={14} /> : <Mic size={14} />}
            {m === "screen" ? "Screen" : "Voice"}
          </button>
        ))}
      </div>

      <div className="relative min-h-[190px] flex-1 overflow-hidden rounded-2xl ring-1 ring-white/10">
        {mode === "screen" ? (
          <>
            <Wallpaper />
            {/* the area being recorded */}
            <div className="absolute inset-[16%_14%_14%_14%] rounded-lg border-2 border-dashed border-white/70 bg-white/[0.03]">
              <span className="absolute -top-6 left-0 rounded-md bg-black/70 px-1.5 py-0.5 text-[10.5px] font-semibold text-white/80 tabular-nums">
                1920 × 1080 · {opts.fps60 ? 60 : 30} fps
              </span>
              {opts.pointer && <MousePointer2 size={18} className="absolute top-1/2 left-[58%] fill-white text-black" />}
            </div>
            <AnimatePresence>
              {phase === "count" && (
                <motion.span
                  key={count}
                  className="absolute inset-0 grid place-items-center text-[64px] font-bold text-white tabular-nums [text-shadow:0_4px_30px_rgba(0,0,0,0.6)]"
                  initial={{ opacity: 0, scale: 1.4 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                >
                  {count}
                </motion.span>
              )}
            </AnimatePresence>
          </>
        ) : (
          <div className="absolute inset-0 flex items-center gap-[3px] bg-[#0d0e10] px-5">
            {wave.map((v, i) => (
              <span
                key={i}
                className={clsx("flex-1 rounded-full transition-[height] duration-100", phase === "rec" ? "bg-[#f87171]" : "bg-white/20")}
                style={{ height: `${Math.max(4, v * 100)}%`, opacity: 0.35 + (i / wave.length) * 0.65 }}
              />
            ))}
          </div>
        )}

        {/* the island, as it looks while recording */}
        <div className="absolute top-2.5 left-1/2 -translate-x-1/2">
          <motion.div layout className="island-shape flex h-[30px] items-center gap-2.5 rounded-full px-3.5 text-[12px] font-semibold">
            <AnimatePresence mode="popLayout" initial={false}>
              {going ? (
                <motion.span key="rec" className="flex items-center gap-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <span className={clsx("size-2.5 rounded-full bg-[#ef4444] shadow-[0_0_10px_#ef4444]", phase === "rec" && "animate-pulse")} />
                  <span className="tabular-nums">{mmss(secs)}</span>
                  {mode === "voice" && <Mic size={12} className="text-white/60" />}
                </motion.span>
              ) : phase === "saved" ? (
                <motion.span key="saved" className="flex items-center gap-1.5 text-[#4ade80]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <Check size={13} /> Saved · {mode === "screen" ? "MP4" : opts.wav ? "WAV" : "M4A"}
                </motion.span>
              ) : (
                <motion.span key="idle" className="tabular-nums text-white/80" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  {phase === "count" ? "Starting…" : "Ready"}
                </motion.span>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {mode === "screen" ? (
          <>
            <Toggle on={opts.fps60} onClick={() => flip("fps60")} icon={<span className="text-[11px] tabular-nums">{opts.fps60 ? 60 : 30}</span>}>fps</Toggle>
            <Toggle on={opts.pointer} onClick={() => flip("pointer")} icon={<MousePointer2 size={13} />}>Pointer</Toggle>
            <Toggle on={opts.pc} onClick={() => flip("pc")} icon={<Volume2 size={13} />}>PC sound</Toggle>
            <Toggle on={opts.mic} onClick={() => flip("mic")} icon={<Mic size={13} />}>Microphone</Toggle>
          </>
        ) : (
          <>
            <Toggle on={!opts.wav} onClick={() => flip("wav")} icon={<span className="text-[10.5px]">{opts.wav ? "WAV" : "M4A"}</span>}>Format</Toggle>
            <Toggle on={opts.pc} onClick={() => flip("pc")} icon={<Volume2 size={13} />}>Include PC sound</Toggle>
          </>
        )}
        <span className="ml-auto flex gap-2">
          {going && (
            <button
              onClick={() => setPhase(phase === "rec" ? "paused" : "rec")}
              aria-label={phase === "rec" ? "Pause" : "Resume"}
              className="grid size-9 place-items-center rounded-full bg-white/[0.08] text-white ring-1 ring-white/10 hover:bg-white/[0.12]"
            >
              {phase === "rec" ? <Pause size={14} className="fill-current" /> : <Play size={14} className="ml-0.5 fill-current" />}
            </button>
          )}
          <button
            onClick={() => (going ? setPhase("saved") : start())}
            disabled={phase === "count"}
            className={clsx(
              "flex h-9 items-center gap-2 rounded-full px-4 text-[13px] font-semibold transition-colors",
              going ? "bg-white text-black" : "bg-[#ef4444] text-white hover:bg-[#f05555]",
            )}
          >
            {going ? <Square size={12} className="fill-current" /> : <span className="size-2.5 rounded-full bg-white" />}
            {going ? "Stop and save" : "Record"}
          </button>
        </span>
      </div>
    </div>
  );
}
