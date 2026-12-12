/**
 * What is being counted down to, and how long is left: Nowruz, birthdays and
 * dates of your own, each kept in the calendar it was given in.
 */
import { fromJalali, jalaliMonthDays, toJalali } from "../lib/jalali.ts";
import { yearTurn } from "./nowruz.ts";

export type CalendarKind = "jalali" | "gregorian";

/** A birthday or a date, as it was typed in. */
export interface CountdownDate {
  id: string;
  kind: "birthday" | "date";
  /** who, or what */
  name: string;
  /** the calendar it is kept in: a yearly one comes round by it */
  calendar: CalendarKind;
  /** the year born, or the year a date falls in; null when it was left out */
  year: number | null;
  /** 1-12 */
  month: number;
  day: number;
  /** birthdays always are */
  yearly: boolean;
  /** when it was added, in ms: where a one-time date's progress starts */
  added: number;
}

export interface CountdownConfig {
  nowruz: boolean;
  dates: CountdownDate[];
  /** show them on the island's Today tab too, and say so there on the day */
  island: boolean;
}

/** The next time something comes round. */
export interface Upcoming {
  id: string;
  kind: "nowruz" | CountdownDate["kind"];
  name: string;
  calendar: CalendarKind;
  /** the moment: midnight as its day starts, or for Nowruz when the year turns */
  at: number;
  /** when its day is over */
  until: number;
  /** where the count started: the last time round, or when a one-time date was added */
  from: number;
  /** whole days from today to its day; 0 on the day itself */
  days: number;
  /** it is here: its day has started, or the year has turned */
  here: boolean;
  /** Nowruz: the year beginning. Yearly, with the year known: how many years it makes. */
  years: number | null;
}

const DAY_MS = 86_400_000;
export const NOWRUZ_ID = "nowruz";

const startOfDay = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
/** Midnight `n` days on, by the calendar, so a day the clocks change is still one day. */
const addDays = (midnight: number, n: number) => {
  const d = new Date(midnight);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
};
const daysBetween = (a: number, b: number) => Math.round((startOfDay(b) - startOfDay(a)) / DAY_MS);

/** Days in a month of either calendar. */
export const monthDays = (c: CalendarKind, y: number, m: number) =>
  c === "jalali" ? jalaliMonthDays(y, m) : new Date(y, m, 0).getDate();

/** The longest a month ever gets, for a date that comes round every year. */
export const monthDaysMax = (c: CalendarKind, m: number) =>
  c === "jalali" ? (m <= 6 ? 31 : 30) : new Date(2024, m, 0).getDate();

/** This year in either calendar. */
export const yearIn = (c: CalendarKind, now: Date) => (c === "jalali" ? toJalali(now).y : now.getFullYear());

/**
 * Midnight on a day of either calendar. 30 Esfand and 29 February are kept on
 * the month's last day in the years without them, rather than spilling over.
 */
function dayOf(c: CalendarKind, y: number, m: number, d: number): number {
  const day = Math.min(d, monthDays(c, y, m));
  return (c === "jalali" ? fromJalali(y, m, day) : new Date(y, m - 1, day)).getTime();
}

function nowruz(now: number): Upcoming {
  // 1 Farvardin's year is the one that may have just begun
  let y = toJalali(new Date(now)).y;
  // the year can turn the evening before 1 Farvardin; the day itself is part of it
  const over = (year: number) => addDays(dayOf("jalali", year, 1, 1), 1);
  if (now >= over(y)) y++;
  const at = yearTurn(y);
  return {
    id: NOWRUZ_ID,
    kind: "nowruz",
    name: "",
    calendar: "jalali",
    at,
    until: over(y),
    from: yearTurn(y - 1),
    days: Math.max(0, daysBetween(now, at)),
    here: now >= at,
    years: y,
  };
}

/** When a date next comes round; null once a one-time date has gone by. */
export function nextOf(c: CountdownDate, now: number): Upcoming | null {
  const today = startOfDay(now);
  let y: number;
  let at: number;
  if (c.yearly) {
    y = yearIn(c.calendar, new Date(now));
    at = dayOf(c.calendar, y, c.month, c.day);
    if (at < today) at = dayOf(c.calendar, ++y, c.month, c.day);
  } else {
    if (c.year == null) return null;
    y = c.year;
    at = dayOf(c.calendar, y, c.month, c.day);
    if (at < today) return null;
  }
  const years = c.yearly && c.year != null && y > c.year ? y - c.year : null;
  return {
    id: c.id,
    kind: c.kind,
    name: c.name,
    calendar: c.calendar,
    at,
    until: addDays(at, 1),
    from: c.yearly ? dayOf(c.calendar, y - 1, c.month, c.day) : Math.min(c.added, at),
    days: daysBetween(now, at),
    here: at <= now,
    years,
  };
}

/** Everything still to come, soonest first. */
export function upcoming(c: Pick<CountdownConfig, "nowruz" | "dates">, now: number): Upcoming[] {
  const all = c.dates.map((d) => nextOf(d, now)).filter((u): u is Upcoming => u !== null);
  if (c.nowruz) all.push(nowruz(now));
  return all.sort((a, b) => a.at - b.at);
}

/** Nowruz is counted to the second over its last day. */
export const isFinal = (u: Upcoming, now: number) => u.kind === "nowruz" && !u.here && u.at - now < DAY_MS;

/** How much of the wait is behind us, 0 to 1. */
export const waited = (u: Upcoming, now: number) =>
  u.here || u.at <= u.from ? 1 : Math.min(1, Math.max(0, (now - u.from) / (u.at - u.from)));
