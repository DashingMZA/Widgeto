/**
 * Colours as numbers: sRGB, HSL and OKLCH. Pure functions, no dependencies.
 * OKLab after Björn Ottosson, which is also what CSS `oklch()` means.
 */

/** 0 – 1 each */
export type Rgb = [r: number, g: number, b: number];
/** lightness 0 – 1, chroma, hue in degrees */
export type Lch = [l: number, c: number, h: number];
export type Lab = [l: number, a: number, b: number];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** "#rgb" or "#rrggbb", with or without the hash; null when it is neither. */
export function parseHex(text: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

export function toRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function toHex(rgb: Rgb): string {
  return `#${rgb.map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, "0")).join("")}`;
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function rgbToLab(rgb: Rgb): Lab {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** May lie outside 0 – 1: not every OKLab colour can be shown. */
export function labToRgb([L, a, b]: Lab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

export function labToLch([l, a, b]: Lab): Lch {
  const c = Math.hypot(a, b);
  // a grey has no hue; the noise in the sums would give it one
  if (c < 1e-4) return [l, 0, 0];
  return [l, c, ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}

export function lchToLab([l, c, h]: Lch): Lab {
  const t = (h * Math.PI) / 180;
  return [l, c * Math.cos(t), c * Math.sin(t)];
}

export const toLch = (hex: string): Lch => labToLch(rgbToLab(toRgb(hex)));

const EPS = 0.0005;
const shows = (rgb: Rgb) => rgb.every((v) => v >= -EPS && v <= 1 + EPS);

/** The nearest colour that can be shown: the same lightness and hue, with as much of the chroma as fits. */
export function fromLch([l, c, h]: Lch): string {
  const L = clamp01(l);
  const at = (chroma: number) => labToRgb(lchToLab([L, chroma, h]));
  if (shows(at(c))) return toHex(at(c));
  let lo = 0;
  let hi = c;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (shows(at(mid))) lo = mid;
    else hi = mid;
  }
  return toHex(at(lo));
}

/** Hue in degrees, the others 0 – 1. */
export function toHsl(hex: string): [h: number, s: number, l: number] {
  const [r, g, b] = toRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

/** Every way the panel offers to copy a colour. */
export function formats(hex: string) {
  const rgb = toRgb(hex).map((v) => Math.round(v * 255));
  const [h, s, l] = toHsl(hex);
  const [ol, oc, oh] = toLch(hex);
  return {
    HEX: hex.toUpperCase(),
    RGB: `rgb(${rgb.join(", ")})`,
    HSL: `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`,
    OKLCH: `oklch(${(ol * 100).toFixed(1)}% ${oc.toFixed(3)} ${oh.toFixed(1)})`,
  };
}

const luminance = (hex: string) => {
  const [r, g, b] = toRgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast, 1 – 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Black or white, whichever reads better on it. */
export const inkOn = (hex: string) =>
  contrast(hex, "#ffffff") >= contrast(hex, "#000000") ? "#ffffff" : "#000000";

/** Hue in degrees, saturation and value 0 – 1: the axes a picker's square and strip are drawn on. */
export function toHsv(hex: string): [h: number, s: number, v: number] {
  const [r, g, b] = toRgb(hex);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const s = max === 0 ? 0 : d / max;
  if (d === 0) return [0, s, max];
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, max];
}

export function fromHsv(h: number, s: number, v: number): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return toHex([f(5), f(3), f(1)]);
}
