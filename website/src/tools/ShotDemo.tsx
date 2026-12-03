import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Check, Copy, Crop, Grid2x2, Highlighter, PenLine, Redo2, Save, Square, Type, Undo2 } from "lucide-react";
import clsx from "clsx";
import { useInterval } from "../lib/live";

/** What the annotator draws, one step at a time; each is a tool. */
const STEPS = [
  { tool: "box", label: "Box" },
  { tool: "arrow", label: "Arrow" },
  { tool: "text", label: "Text" },
  { tool: "mark", label: "Highlight" },
  { tool: "blur", label: "Blur" },
] as const;
type ToolId = (typeof STEPS)[number]["tool"];

const TOOLBAR: { id: ToolId | "crop" | "pen"; icon: typeof Crop; label: string }[] = [
  { id: "crop", icon: Crop, label: "Crop" },
  { id: "pen", icon: PenLine, label: "Pen" },
  { id: "arrow", icon: ArrowUpRight, label: "Arrow" },
  { id: "box", icon: Square, label: "Box" },
  { id: "text", icon: Type, label: "Text" },
  { id: "mark", icon: Highlighter, label: "Highlight" },
  { id: "blur", icon: Grid2x2, label: "Blur" },
];

const PINK = "#ff4dd8";
const pct = (v: number, of: number) => `${(v / of) * 100}%`;
const at = (x: number, y: number, w: number, h: number) => ({ left: pct(x, 160), top: pct(y, 100), width: pct(w, 160), height: pct(h, 100) });

const BARS = [38, 52, 44, 70, 58, 47];
const MOSAIC = Array.from({ length: 24 }, (_, i) => 18 + ((i * 37) % 23));

export function ShotDemo() {
  // how many steps are drawn; one past the last shows the copy
  const [n, setN] = useState(0);
  useInterval(() => setN((x) => (x >= STEPS.length + 1 ? 0 : x + 1)), 1500);
  const drawn = (t: ToolId) => STEPS.findIndex((s) => s.tool === t) < n;
  const active = STEPS[Math.min(n, STEPS.length) - 1]?.tool;
  const done = n > STEPS.length;

  return (
    <div className="flex h-full flex-col">
      {/* the annotator's toolbar */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-2xl bg-[#111214] p-1.5 ring-1 ring-white/10 [scrollbar-width:none]">
        {TOOLBAR.map(({ id, icon: Icon, label }) => {
          const step = STEPS.findIndex((s) => s.tool === id);
          return (
            <button
              key={id}
              title={label}
              aria-label={label}
              onClick={() => step >= 0 && setN(step + 1)}
              className={clsx(
                "grid size-8 shrink-0 place-items-center rounded-lg transition-colors",
                active === id ? "bg-white text-black" : "text-ink-300 hover:bg-white/[0.07] hover:text-white",
              )}
            >
              <Icon size={15} />
            </button>
          );
        })}
        <span className="mx-1 h-5 w-px shrink-0 bg-white/10" />
        {[PINK, "#facc15", "#60a5fa", "#ffffff"].map((c) => (
          <span key={c} className="size-4 shrink-0 rounded-full" style={{ background: c, boxShadow: c === PINK ? `0 0 0 2px #111214, 0 0 0 3.5px ${c}` : undefined }} />
        ))}
        <span className="mx-1 h-5 w-px shrink-0 bg-white/10" />
        <Undo2 size={15} className="mx-1 shrink-0 text-ink-300" />
        <Redo2 size={15} className="mx-1 shrink-0 text-ink-500" />
        <span className="ml-auto flex shrink-0 gap-1 pl-2">
          <span className="flex h-8 items-center gap-1.5 rounded-lg bg-white/[0.07] px-2.5 text-[12px] font-semibold text-ink-100">
            <Copy size={13} /> Copy
          </span>
          <span className="flex h-8 items-center gap-1.5 rounded-lg bg-[#7c5cff] px-2.5 text-[12px] font-semibold text-white">
            <Save size={13} /> Save
          </span>
        </span>
      </div>

      {/* the picture, and what is drawn on it */}
      <div className="relative mt-3 flex flex-1 items-center justify-center">
        <div className="relative aspect-[16/10] w-full max-w-[560px] overflow-hidden rounded-xl bg-[#1b1d2e] shadow-2xl ring-1 ring-white/10">
          <div className="absolute inset-x-0 top-0 flex h-[9%] items-center gap-1.5 bg-black/30 px-3">
            {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
              <span key={c} className="size-2 rounded-full" style={{ background: c }} />
            ))}
            <span className="ml-2 text-[10px] text-white/40">Weekly report</span>
          </div>
          <div className="absolute text-[clamp(9px,1.6vw,12px)] font-semibold text-white/80" style={at(12, 14, 60, 8)}>
            Sales by week
          </div>
          <div className="absolute flex items-end gap-[6%]" style={at(12, 26, 76, 58)}>
            {BARS.map((h, i) => (
              <span key={i} className="flex-1 rounded-t-[3px] bg-gradient-to-t from-[#5b3df5] to-[#a08bff]" style={{ height: `${h + 28}%` }} />
            ))}
          </div>
          <div className="absolute rounded-lg bg-white/[0.06] ring-1 ring-white/10" style={at(100, 40, 52, 50)} />
          <div className="absolute text-[clamp(7px,1.2vw,10px)] text-white/45" style={at(104, 43, 44, 6)}>Send to</div>
          <div className="absolute text-[clamp(7px,1.3vw,11px)] font-medium text-white/85" style={at(104, 50, 46, 7)}>sam@example.com</div>
          <div className="absolute space-y-[10%]" style={at(104, 63, 42, 20)}>
            <span className="block h-[3px] w-full rounded bg-white/35" />
            <span className="block h-[3px] w-4/5 rounded bg-white/25" />
            <span className="block h-[3px] w-3/5 rounded bg-white/25" />
          </div>

          {/* blur: the address turns to big pixels */}
          <AnimatePresence>
            {drawn("blur") && (
              <motion.div
                className="absolute grid grid-cols-12 grid-rows-2 overflow-hidden rounded-sm"
                style={at(103, 49, 45, 8)}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                {MOSAIC.map((l, i) => (
                  <span key={i} style={{ background: `hsl(240 12% ${l}%)` }} />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
          {/* highlight: a soft yellow stroke over a line */}
          <AnimatePresence>
            {drawn("mark") && (
              <motion.span
                className="absolute origin-left rounded-sm bg-[#facc15]/45 mix-blend-screen"
                style={at(103, 61.5, 44, 5)}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1, transition: { duration: 0.5 } }}
                exit={{ opacity: 0 }}
              />
            )}
          </AnimatePresence>

          <svg viewBox="0 0 160 100" className="pointer-events-none absolute inset-0 size-full" fill="none">
            <defs>
              <marker id="shot-head" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" fill={PINK} />
              </marker>
            </defs>
            <AnimatePresence>
              {drawn("box") && (
                <motion.rect
                  key="box"
                  x={8} y={22} width={84} height={66} rx={2}
                  stroke={PINK} strokeWidth={1.3}
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1, transition: { duration: 0.7, ease: "easeInOut" } }}
                  exit={{ opacity: 0 }}
                />
              )}
              {drawn("arrow") && (
                <motion.path
                  key="arrow"
                  d="M126 24 Q 108 22 86 42"
                  stroke={PINK} strokeWidth={1.6} strokeLinecap="round"
                  markerEnd="url(#shot-head)"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1, transition: { duration: 0.5 } }}
                  exit={{ opacity: 0 }}
                />
              )}
              {drawn("text") && (
                <motion.text
                  key="text"
                  x={128} y={21}
                  fill={PINK}
                  fontSize={7.5}
                  fontWeight={700}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                >
                  Best week
                </motion.text>
              )}
            </AnimatePresence>
          </svg>

          <AnimatePresence>
            {done && (
              <motion.div
                className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/85 px-3.5 py-1.5 text-[12px] font-semibold text-[#4ade80] ring-1 ring-white/10"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
              >
                <Check size={14} /> Copied and saved
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
