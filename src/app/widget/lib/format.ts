import { digits, fmtNumber } from "@/shared/i18n/format";

export { pad } from "@/shared/lib/math";

/** Bytes per second in the largest sensible unit. */
export function bytesRate(bps: number): [string, "MB/S" | "KB/S" | "B/S"] {
  if (bps >= 1_000_000) return [(bps / 1_048_576).toFixed(1), "MB/S"];
  if (bps >= 1_000) return [(bps / 1024).toFixed(0), "KB/S"];
  return [Math.round(bps).toString(), "B/S"];
}

export const gigabytes = (bytes: number) => bytes / 1_000_000_000;

/**
 * A price at the precision it deserves: whole numbers once into the
 * thousands, cents below that, and three significant digits for the tiny
 * coins that trade at fractions of a cent. `compact` shortens anything from
 * ten million up — 18 billion toman reads better as "18B".
 */
export function price(n: number, compact = false): string {
  const abs = Math.abs(n);
  if (compact && abs >= 1e7) {
    return fmtNumber(n, { notation: "compact", maximumFractionDigits: abs >= 1e9 ? 2 : 1 });
  }
  if (abs >= 1000) return fmtNumber(Math.round(n));
  if (abs >= 1) return fmtNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (abs === 0) return fmtNumber(0);
  return fmtNumber(n, { maximumSignificantDigits: 3 });
}

/** A signed percentage, "+2.40%" — always left to right, digits localised. */
export const percent = (v: number) => digits(`${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}%`);

/** Seconds as m:ss, for track position. */
export const mmss = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Minutes past midnight as HH:MM, for calendar events. */
export const hhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
