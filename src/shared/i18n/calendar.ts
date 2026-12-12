/**
 * Just enough of the calendar to draw a month strip in either language: the
 * Gregorian one in English, the Solar Hijri (Jalali) one in Persian.
 */
import { jalaliMonthDays, toJalali } from "@/shared/lib/jalali";
import { getLang } from "./locale";

/** Day of the month in the UI's calendar. */
export const dayOfMonth = (d: Date) => (getLang() === "fa" ? toJalali(d).d : d.getDate());

/** Month index in the UI's calendar (only good for comparing two dates). */
export const monthOf = (d: Date) => (getLang() === "fa" ? toJalali(d).m : d.getMonth());

/** Days in the month that holds `d`, in the UI's calendar. */
export function daysInMonth(d: Date): number {
  if (getLang() !== "fa") return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const { y, m } = toJalali(d);
  return jalaliMonthDays(y, m);
}

/** First day of the week: Saturday in Persian, Sunday in English (0 = Sunday). */
export const weekStart = () => (getLang() === "fa" ? 6 : 0);
