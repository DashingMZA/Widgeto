/**
 * How a countdown is said, in either language. The widget, the island and the
 * manager all say it the same way, so the words live here rather than in each
 * window's own dictionary.
 */
import { digits, fmtDate } from "@/shared/i18n/format";
import { getLang } from "@/shared/i18n/locale";
import { pad } from "@/shared/lib/math";
import { toJalali } from "@/shared/lib/jalali";
import type { CalendarKind, CountdownDate, Upcoming } from "./next";

const fa = () => getLang() === "fa";

const JALALI_EN = [
  "Farvardin", "Ordibehesht", "Khordad", "Tir", "Mordad", "Shahrivar",
  "Mehr", "Aban", "Azar", "Dey", "Bahman", "Esfand",
];
const JALALI_FA = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
];
const GREGORIAN_EN = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const GREGORIAN_FA = [
  "ژانویه", "فوریه", "مارس", "آوریل", "مه", "ژوئن",
  "ژوئیه", "اوت", "سپتامبر", "اکتبر", "نوامبر", "دسامبر",
];

/** A calendar's twelve months in the UI's language. */
export const monthNames = (c: CalendarKind) =>
  c === "jalali" ? (fa() ? JALALI_FA : JALALI_EN) : fa() ? GREGORIAN_FA : GREGORIAN_EN;

/** "Nowruz 1406", "Sara’s birthday", or the date's own name. */
export function titleOf(u: Pick<Upcoming, "kind" | "name"> & { years?: number | null }): string {
  if (u.kind === "nowruz") return `${fa() ? "نوروز" : "Nowruz"}${u.years ? ` ${digits(u.years)}` : ""}`;
  if (u.kind === "birthday") return fa() ? `تولد ${u.name}` : `${u.name}’s birthday`;
  return u.name;
}

/** Just "day" or "days", for beside a big number; Persian has the one form. */
export const dayUnit = (n: number) => (fa() ? "روز" : n === 1 ? "day" : "days");

/** "98 days", "tomorrow", "today". */
export function daysLabel(u: Pick<Upcoming, "days" | "here">): string {
  if (u.here || u.days === 0) return fa() ? "امروز" : "today";
  if (u.days === 1) return fa() ? "فردا" : "tomorrow";
  return `${digits(u.days)} ${dayUnit(u.days)}`;
}

/** Hours, minutes and seconds still to go: "5:04:09". */
export function clockLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return digits(`${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`);
}

const named = (c: CalendarKind, d: number, m: number, y?: number) =>
  `${digits(d)} ${monthNames(c)[m - 1]}${y ? ` ${digits(y)}` : ""}`;

/**
 * When it is, in the calendar it is kept in: "Tue 15 Mehr". Nowruz is a
 * moment rather than a day, so it says the time, in the UI's own calendar:
 * the year often turns the evening before 1 Farvardin.
 */
export function whenOf(u: Upcoming, h24: boolean): string {
  const at = new Date(u.at);
  const weekday = fmtDate(at, { weekday: "short" });
  if (u.kind === "nowruz") {
    const c: CalendarKind = fa() ? "jalali" : "gregorian";
    const j = toJalali(at);
    const day = c === "jalali" ? named(c, j.d, j.m) : named(c, at.getDate(), at.getMonth() + 1);
    return `${weekday} ${day}${fa() ? "،" : ","} ${fmtDate(at, { hour: "numeric", minute: "2-digit", hour12: !h24 })}`;
  }
  const j = u.calendar === "jalali" ? toJalali(at) : null;
  return `${weekday} ${j ? named("jalali", j.d, j.m) : named("gregorian", at.getDate(), at.getMonth() + 1)}`;
}

/** The date as it was typed in: "15 Mehr 1370". */
export const typedDate = (c: CountdownDate) => named(c.calendar, c.day, c.month, c.year ?? undefined);

/** What the day brings: "Turns 35", "10 years"; null when there is nothing to add. */
export function yearsOf(u: Upcoming): string | null {
  if (u.kind === "nowruz" || u.years == null) return null;
  const n = digits(u.years);
  if (u.kind === "birthday") return fa() ? `${n} ساله می‌شود` : `Turns ${n}`;
  return fa() ? `${n} سال` : u.years === 1 ? "1 year" : `${n} years`;
}

/** The pop-out that says its day has come. */
export function newsOf(u: Upcoming): { title: string; subtitle: string } {
  if (u.kind === "nowruz") {
    const y = digits(u.years ?? 0);
    return { title: greetingOf(u), subtitle: fa() ? `سال ${y} آغاز شد` : `${y} has begun` };
  }
  return { title: titleOf(u), subtitle: [fa() ? "امروز" : "Today", yearsOf(u)].filter(Boolean).join(" · ") };
}

/** What to say on the day. */
export function greetingOf(u: Upcoming): string {
  if (u.kind === "nowruz") return fa() ? "نوروز مبارک" : "Happy Nowruz";
  if (u.kind === "birthday") return fa() ? "تولدت مبارک" : "Happy birthday";
  return fa() ? "امروز است" : "It’s today";
}
