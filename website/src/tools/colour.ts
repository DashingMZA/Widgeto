/** Just enough colour maths for the demo: sRGB ⇄ OKLab, and mixing and turning hues there. */

type Vec = [number, number, number];

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function rgbOf(hex: string): Vec {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function hexOf([r, g, b]: Vec): string {
  return `#${[r, g, b].map((v) => Math.round(clamp(v) * 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

export function toLab([r, g, b]: Vec): Vec {
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function fromLab([L, a, b]: Vec): Vec {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** Halfway is halfway to the eye, not to the screen. */
export function mix(a: string, b: string, t: number): string {
  const A = toLab(rgbOf(a));
  const B = toLab(rgbOf(b));
  return hexOf(fromLab([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]));
}

export function lch(hex: string): Vec {
  const [L, a, b] = toLab(rgbOf(hex));
  return [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}

/** The same colour with its hue turned and its lightness moved; a little chroma is given up to stay on screen. */
export function shift(hex: string, deg: number, dL = 0): string {
  const [L, C, H] = lch(hex);
  const h = ((H + deg) * Math.PI) / 180;
  for (let c = C; c >= 0; c -= 0.01) {
    const rgb = fromLab([Math.min(0.98, Math.max(0.05, L + dL)), c * Math.cos(h), c * Math.sin(h)]);
    if (rgb.every((v) => v >= -0.001 && v <= 1.001)) return hexOf(rgb);
  }
  return hex;
}

export const rgbText = (hex: string) => rgbOf(hex).map((v) => Math.round(v * 255)).join(", ");

export function hslText(hex: string): string {
  const [r, g, b] = rgbOf(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `${Math.round((h * 60 + 360) % 360)}° ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

export function oklchText(hex: string): string {
  const [L, C, H] = lch(hex);
  return `${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${H.toFixed(0)}`;
}

/** Dark text or light text, whichever reads better on it. */
export const inkOn = (hex: string) => (toLab(rgbOf(hex))[0] > 0.68 ? "#0a0a0b" : "#ffffff");
