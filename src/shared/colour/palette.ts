import { fromLch, labToLch, lchToLab, rgbToLab, toLch, toRgb, type Lab } from "./convert";

/** Palettes from one colour, and blends of two. All worked out in OKLCH, where equal steps look equal. */

export const HARMONIES = ["complementary", "analogous", "triadic", "split", "tetradic", "monochrome"] as const;
export type Harmony = (typeof HARMONIES)[number];

const TURNS: Record<Exclude<Harmony, "monochrome">, number[]> = {
  complementary: [0, 180],
  analogous: [-60, -30, 0, 30, 60],
  triadic: [0, 120, 240],
  split: [0, 150, 210],
  tetradic: [0, 90, 180, 270],
};

const turn = (h: number, by: number) => (h + by + 360) % 360;

export function harmony(hex: string, kind: Harmony): string[] {
  const [l, c, h] = toLch(hex);
  if (kind === "monochrome") {
    // five lightnesses around it, kept clear of pure black and white
    const from = Math.min(0.62, Math.max(0.38, l));
    return [-0.3, -0.15, 0, 0.15, 0.3].map((d) => (d === 0 ? hex : fromLch([from + d, c, h])));
  }
  return TURNS[kind].map((by) => (by === 0 ? hex : fromLch([l, c, turn(h, by)])));
}

export const SHADE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
const SHADE_L = [0.975, 0.945, 0.89, 0.815, 0.72, 0.63, 0.55, 0.47, 0.39, 0.315, 0.24];

/** A 50 – 950 scale, with the colour itself at the step it is nearest to. */
export function shades(hex: string): { step: number; hex: string; base: boolean }[] {
  const [l, c, h] = toLch(hex);
  let nearest = 0;
  SHADE_L.forEach((x, i) => {
    if (Math.abs(x - l) < Math.abs(SHADE_L[nearest] - l)) nearest = i;
  });
  return SHADE_STEPS.map((step, i) => {
    if (i === nearest) return { step, hex, base: true };
    // the ends carry less colour, as they do in any ramp made by hand
    const edge = Math.abs(i - 5) / 5;
    return { step, hex: fromLch([SHADE_L[i], c * (1 - 0.55 * edge * edge), h]), base: false };
  });
}

/** `t` of the way from `a` to `b`, as the eye sees it. */
export function mix(a: string, b: string, t: number): string {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const x = rgbToLab(toRgb(a));
  const y = rgbToLab(toRgb(b));
  return fromLch(labToLch(x.map((v, i) => v + (y[i] - v) * t) as Lab));
}

/** Both ends and the blends between them. */
export const blend = (a: string, b: string, n = 5): string[] =>
  Array.from({ length: n }, (_, i) => mix(a, b, i / (n - 1)));

/** How different two colours look; 0.02 is barely visible. */
export function distance(a: string, b: string): number {
  const x = lchToLab(toLch(a));
  const y = lchToLab(toLch(b));
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/**
 * Colours that go with this one, best first. Near and opposite hues sit well
 * together; on top of that a partner needs enough lightness apart to be told
 * from it, and about as much colour, so neither shouts the other down.
 */
export function partners(hex: string, n = 6): string[] {
  const [l, c, h] = toLch(hex);
  // a grey goes with anything: give it some colour to find company for
  const chroma = Math.max(c, 0.09);
  const hues: [by: number, worth: number][] = [
    [180, 1], [150, 0.92], [210, 0.92], [120, 0.82], [240, 0.82],
    [30, 0.75], [-30, 0.75], [60, 0.66], [-60, 0.66], [90, 0.6], [-90, 0.6],
  ];
  const found: { hex: string; score: number }[] = [];
  for (const [by, worth] of hues) {
    for (const dl of [-0.4, -0.28, -0.14, 0, 0.14, 0.28, 0.4]) {
      // black and white still get partners that can be seen as a colour
      const pl = Math.min(0.9, Math.max(0.3, l + dl));
      const made = fromLch([pl, chroma, turn(h, by)]);
      // what could be shown may be duller than what was asked for
      const got = toLch(made);
      const gap = Math.min(1, Math.abs(got[0] - l) / 0.2);
      const even = 1 - Math.min(1, Math.abs(got[1] - chroma) / 0.15);
      found.push({ hex: made, score: worth * 0.5 + gap * 0.3 + even * 0.2 });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const out: string[] = [];
  for (const f of found) {
    if (out.length === n) break;
    if (out.every((o) => distance(o, f.hex) > 0.11)) out.push(f.hex);
  }
  return out;
}

export type PaletteFormat = "hex" | "css" | "json";

/** A palette as text to paste. */
export function exportPalette(colours: string[], as: PaletteFormat): string {
  const list = colours.map((c) => c.toUpperCase());
  if (as === "css") return `:root {\n${list.map((c, i) => `  --colour-${i + 1}: ${c};`).join("\n")}\n}`;
  if (as === "json") return JSON.stringify(list, null, 2);
  return list.join("\n");
}
