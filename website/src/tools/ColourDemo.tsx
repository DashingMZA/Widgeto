import { useMemo, useState } from "react";
import { Check, Copy, Pipette } from "lucide-react";
import clsx from "clsx";
import { useInterval } from "../lib/live";
import { hexOf, hslText, inkOn, lch, mix, oklchText, rgbOf, rgbText, shift } from "./colour";

/** Colours "picked off the screen", one after another until the visitor takes over. */
const PICKS = ["#7C5CFF", "#FF6B4A", "#1FB58F", "#F2B33D", "#3D8BFF", "#E2477F"];

const HARMONIES = {
  Complementary: (c: string) => [shift(c, 0, -0.18), c, shift(c, 0, 0.14), shift(c, 180), shift(c, 180, 0.14)],
  Analogous: (c: string) => [shift(c, -60), shift(c, -30), c, shift(c, 30), shift(c, 60)],
  Triadic: (c: string) => [shift(c, -120), shift(c, -120, 0.15), c, shift(c, 120, 0.15), shift(c, 120)],
  Shades: (c: string) => [0.3, 0.15, 0, -0.15, -0.3].map((d) => shift(c, 0, d)),
} as const;
type Harmony = keyof typeof HARMONIES;

/** A partner that sits well beside it: a turn of the hue, lighter or darker as needed. */
const partnerOf = (c: string) => shift(c, 150, lch(c)[0] > 0.72 ? -0.18 : 0.12);

function Loupe({ colour }: { colour: string }) {
  // the pixels around the pointer: the picked one in the middle, its neighbours drifting away from it
  const pixels = useMemo(
    () =>
      Array.from({ length: 81 }, (_, i) => {
        const x = (i % 9) - 4;
        const y = Math.floor(i / 9) - 4;
        if (!x && !y) return colour;
        const [r, g, b] = rgbOf(colour);
        const k = (x * 0.018 - y * 0.024) + Math.sin(i * 12.9) * 0.02;
        return hexOf([r + k, g + k, b + k * 1.4]);
      }),
    [colour],
  );
  return (
    <div className="relative mx-auto size-[150px] shrink-0 overflow-hidden rounded-full shadow-[0_20px_50px_-15px_rgba(0,0,0,0.9)] ring-4 ring-white/15 sm:size-[168px]">
      <div className="grid size-full grid-cols-9 grid-rows-9">
        {pixels.map((p, i) => (
          <span key={i} className="border-[0.5px] border-black/15 transition-colors duration-300" style={{ background: p }} />
        ))}
      </div>
      {/* the pixel under the pointer: the app's plain square outline */}
      <span className="absolute top-1/2 left-1/2 size-[calc(100%/9)] -translate-x-1/2 -translate-y-1/2 outline-2 outline-white" />
      <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md bg-black/75 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
        {colour}
      </span>
    </div>
  );
}

function Chip({ c, big }: { c: string; big?: boolean }) {
  return (
    <span
      title={c}
      className={clsx("flex flex-1 items-end justify-center rounded-lg pb-1 font-mono text-[9.5px] font-semibold transition-colors duration-300", big ? "h-14" : "h-10")}
      style={{ background: c, color: inkOn(c) }}
    >
      <span className="hidden opacity-80 sm:inline">{c.slice(1)}</span>
    </span>
  );
}

export function ColourDemo() {
  const [i, setI] = useState(0);
  const [mine, setMine] = useState(false);
  const [harmony, setHarmony] = useState<Harmony>("Complementary");
  const [t, setT] = useState(0.5);
  const [copied, setCopied] = useState<string | null>(null);
  useInterval(() => setI((n) => (n + 1) % PICKS.length), mine ? null : 3200);

  const c = PICKS[i];
  const palette = useMemo(() => HARMONIES[harmony](c), [harmony, c]);
  const partner = useMemo(() => partnerOf(c), [c]);
  const steps = useMemo(() => Array.from({ length: 7 }, (_, k) => mix(c, partner, k / 6)), [c, partner]);
  const blend = mix(c, partner, t);

  const copy = (v: string) => {
    navigator.clipboard?.writeText(v).catch(() => {});
    setCopied(v);
    setTimeout(() => setCopied((x) => (x === v ? null : x)), 1200);
  };

  return (
    <div className="grid h-full gap-5 sm:grid-cols-[auto_1fr]">
      <div className="flex flex-col items-center gap-4">
        <Loupe colour={c} />
        <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Recent picks">
          {PICKS.map((p, k) => (
            <button
              key={p}
              aria-label={`Pick ${p}`}
              onClick={() => {
                setMine(true);
                setI(k);
              }}
              className="size-6 rounded-full transition-transform hover:scale-110"
              style={{ background: p, boxShadow: k === i ? `0 0 0 2px #0d0e10, 0 0 0 3.5px ${p}` : undefined }}
            />
          ))}
        </div>
        <span className="flex items-center gap-1.5 text-[11.5px] text-ink-400">
          <Pipette size={12} /> Arrow keys move one pixel
        </span>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="grid gap-1.5 min-[440px]:grid-cols-2">
          {[
            ["HEX", c],
            ["RGB", rgbText(c)],
            ["HSL", hslText(c)],
            ["OKLCH", oklchText(c)],
          ].map(([k, v]) => (
            <button
              key={k}
              onClick={() => copy(v)}
              className="group flex min-w-0 items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-left ring-1 ring-white/[0.07] hover:bg-white/[0.08]"
            >
              <span className="w-10 shrink-0 text-[10.5px] font-semibold text-ink-400">{k}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink-100">{v}</span>
              {copied === v ? <Check size={12} className="shrink-0 text-[#4ade80]" /> : <Copy size={12} className="shrink-0 text-ink-500 group-hover:text-ink-200" />}
            </button>
          ))}
        </div>

        <div>
          <div className="flex flex-wrap gap-1">
            {(Object.keys(HARMONIES) as Harmony[]).map((h) => (
              <button
                key={h}
                onClick={() => setHarmony(h)}
                className={clsx(
                  "rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors",
                  harmony === h ? "bg-white text-black" : "text-ink-400 hover:text-white",
                )}
              >
                {h}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-1">
            {palette.map((p, k) => (
              <Chip key={k} c={p} big />
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between text-[11.5px]">
            <span className="font-semibold text-ink-300">Mix with a partner</span>
            <span className="font-mono text-ink-400">{blend}</span>
          </div>
          <div className="mt-2 flex gap-1">
            {steps.map((p, k) => (
              <Chip key={k} c={p} />
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2.5">
            <span className="size-5 shrink-0 rounded-full ring-2 ring-white/15" style={{ background: c }} />
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(t * 100)}
              onChange={(e) => setT(+e.target.value / 100)}
              className="h-1 flex-1 cursor-pointer"
              style={{ accentColor: blend }}
              aria-label="Mix"
            />
            <span className="size-5 shrink-0 rounded-full ring-2 ring-white/15" style={{ background: partner }} />
          </div>
        </div>
      </div>
    </div>
  );
}
