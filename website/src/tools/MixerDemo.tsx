import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Headphones, Mic, MicOff, RotateCcw, Speaker, Volume2, VolumeX } from "lucide-react";
import clsx from "clsx";
import { useInterval } from "../lib/live";
import { Keys } from "../components/Kbd";

const APPS = [
  { name: "Music", hue: 262, level: 70 },
  { name: "Browser", hue: 210, level: 45 },
  { name: "Game", hue: 145, level: 85 },
  { name: "Voice chat", hue: 190, level: 100 },
  { name: "System sounds", hue: 30, level: 35 },
];
const OUTPUTS = [
  { name: "Speakers", icon: Speaker },
  { name: "Headphones", icon: Headphones },
];

function Row({ name, hue, level, muted, peak, onLevel, onMute }: {
  name: string;
  hue: number;
  level: number;
  muted: boolean;
  peak: number;
  onLevel: (v: number) => void;
  onMute: () => void;
}) {
  const shown = muted ? 0 : level;
  return (
    <div className="flex items-center gap-3">
      <span
        className="grid size-8 shrink-0 place-items-center rounded-lg text-[13px] font-bold text-white"
        style={{ background: `linear-gradient(135deg, hsl(${hue} 65% 52%), hsl(${hue + 30} 60% 36%))` }}
      >
        {name[0]}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between">
          <span className="truncate text-[13px] font-medium text-ink-100">{name}</span>
          <span className="text-[11.5px] font-semibold text-ink-400 tabular-nums">{shown}</span>
        </div>
        <div className="relative mt-1.5">
          <input
            type="range"
            min={0}
            max={100}
            value={shown}
            onChange={(e) => onLevel(+e.target.value)}
            className="h-1 w-full cursor-pointer accent-white"
            aria-label={`${name} volume`}
          />
          {/* what it is playing right now */}
          <span className="pointer-events-none absolute -bottom-1.5 left-0 h-[3px] w-full overflow-hidden rounded-full bg-white/[0.05]">
            <span
              className="block h-full rounded-full bg-gradient-to-r from-[#4ade80] to-[#facc15] transition-[width] duration-100"
              style={{ width: `${shown * peak}%` }}
            />
          </span>
        </div>
      </div>
      <button
        onClick={onMute}
        aria-label={muted ? `Unmute ${name}` : `Mute ${name}`}
        className={clsx("grid size-8 shrink-0 place-items-center rounded-lg transition-colors", muted ? "bg-[#f87171]/15 text-[#f87171]" : "text-ink-400 hover:bg-white/[0.06] hover:text-white")}
      >
        {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
      </button>
    </div>
  );
}

export function MixerDemo() {
  const [levels, setLevels] = useState(() => APPS.map((a) => a.level));
  const [muted, setMuted] = useState(() => APPS.map(() => false));
  const [out, setOut] = useState(0);
  const [micOff, setMicOff] = useState(false);
  const [peaks, setPeaks] = useState(() => APPS.map(() => 0.5));
  useInterval(() => setPeaks((p) => p.map((v, i) => (i === 4 ? (Math.random() > 0.85 ? 0.8 : 0) : Math.min(1, Math.max(0.05, v + (Math.random() - 0.5) * 0.5))))), 120);
  const Out = OUTPUTS[out].icon;

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setOut((o) => (o + 1) % OUTPUTS.length)}
          className="flex h-9 items-center gap-2 rounded-full bg-white/[0.06] pr-3 pl-3.5 text-[12.5px] font-semibold text-ink-100 ring-1 ring-white/10 hover:bg-white/[0.1]"
        >
          <Out size={14} /> {OUTPUTS[out].name}
          <ChevronDown size={13} className="text-ink-400" />
        </button>
        <button
          onClick={() => {
            setLevels(APPS.map(() => 100));
            setMuted(APPS.map(() => false));
          }}
          className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-ink-400 hover:text-white"
        >
          <RotateCcw size={13} /> All to 100%
        </button>
      </div>

      <div className="flex-1 space-y-4">
        {APPS.map((a, i) => (
          <Row
            key={a.name}
            {...a}
            level={levels[i]}
            muted={muted[i]}
            peak={muted[i] ? 0 : peaks[i]}
            onLevel={(v) => {
              setLevels((l) => l.map((x, j) => (j === i ? v : x)));
              setMuted((m) => m.map((x, j) => (j === i ? false : x)));
            }}
            onMute={() => setMuted((m) => m.map((x, j) => (j === i ? !x : x)))}
          />
        ))}
      </div>

      {/* one switch for every microphone */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/[0.03] p-3 ring-1 ring-white/[0.07]">
        <button
          onClick={() => setMicOff((v) => !v)}
          aria-pressed={micOff}
          className={clsx(
            "flex h-9 items-center gap-2 rounded-full px-4 text-[12.5px] font-semibold transition-colors",
            micOff ? "bg-[#ef4444] text-white" : "bg-white/[0.08] text-ink-100 hover:bg-white/[0.12]",
          )}
        >
          {micOff ? <MicOff size={14} /> : <Mic size={14} />}
          {micOff ? "Microphones muted" : "Mute every microphone"}
        </button>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={String(micOff)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="text-[12px] text-ink-400"
          >
            {micOff ? "Every app hears silence, until you unmute." : <span className="inline-flex items-center gap-2">or press <Keys keys={["Ctrl", "Alt", "M"]} small /></span>}
          </motion.span>
        </AnimatePresence>
      </div>
    </div>
  );
}
