/**
 * The Solar Hijri (Jalali) calendar, both ways. Reading a date leans on Intl's
 * persian calendar, and writing one works back from that, so there is no
 * conversion table to get wrong and the two can never disagree.
 *
 * Everything is in local time and worked out at noon: a day whose clocks
 * change at midnight has no 00:00 to ask about.
 */

export interface Ymd {
  y: number;
  /** 1-12 */
  m: number;
  d: number;
}

const DAY_MS = 86_400_000;

const parts = new Intl.DateTimeFormat("en-US-u-ca-persian", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

/** A local day as the Jalali calendar writes it. */
export function toJalali(date: Date): Ymd {
  let y = 0, m = 0, d = 0;
  for (const p of parts.formatToParts(date)) {
    if (p.type === "year") y = parseInt(p.value, 10);
    else if (p.type === "month") m = parseInt(p.value, 10);
    else if (p.type === "day") d = parseInt(p.value, 10);
  }
  return { y, m, d };
}

/** Days before month `m`: six months of 31, then 30s. */
const daysBefore = (m: number) => (m <= 7 ? (m - 1) * 31 : 186 + (m - 7) * 30);

/** Noon on 1 Farvardin: always 19 to 22 March of the Gregorian year it starts in. */
function newYear(y: number): Date {
  for (let day = 19; day <= 22; day++) {
    const at = new Date(y + 621, 2, day, 12);
    const j = toJalali(at);
    if (j.y === y && j.m === 1 && j.d === 1) return at;
  }
  return new Date(y + 621, 2, 21, 12);
}

/** 29 or 30 for Esfand, by whether the year is a leap one. */
export function jalaliMonthDays(y: number, m: number): number {
  if (m <= 6) return 31;
  if (m <= 11) return 30;
  const year = Math.round((newYear(y + 1).getTime() - newYear(y).getTime()) / DAY_MS);
  return year - daysBefore(12);
}

/** Midnight at the start of a Jalali day, as a local date. */
export function fromJalali(y: number, m: number, d: number): Date {
  const first = newYear(y);
  return new Date(first.getFullYear(), first.getMonth(), first.getDate() + daysBefore(m) + d - 1);
}
