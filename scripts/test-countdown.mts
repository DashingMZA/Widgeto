/**
 * Checks the countdown's calendars against known days: Jalali dates both
 * ways, the minute each year turns, and when birthdays and dates next come
 * round. Run with `npm run test:countdown`; exits non-zero on a failure.
 */
import { fromJalali, jalaliMonthDays, toJalali } from "../src/shared/lib/jalali.ts";
import { yearTurn } from "../src/shared/countdown/nowruz.ts";
import { isFinal, nextOf, upcoming, waited, type CountdownDate } from "../src/shared/countdown/next.ts";

let failed = 0;
const is = (what: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `  got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};
const ymd = (d: Date | number) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

/* ------------------------------------------------------------ the calendar */
const PAIRS: [string, [number, number, number]][] = [
  ["1979-02-11", [1357, 11, 22]],
  ["2000-03-20", [1379, 1, 1]],
  ["2021-03-20", [1399, 12, 30]],
  ["2021-03-21", [1400, 1, 1]],
  ["2025-03-20", [1403, 12, 30]],
  ["2025-03-21", [1404, 1, 1]],
  ["2026-03-21", [1405, 1, 1]],
  ["2026-12-12", [1405, 9, 21]],
  ["2026-12-21", [1405, 9, 30]],
  ["2027-03-20", [1405, 12, 29]],
  ["2027-03-21", [1406, 1, 1]],
];
for (const [g, [y, m, d]] of PAIRS) {
  is(`${y}/${m}/${d} is ${g}`, ymd(fromJalali(y, m, d)), g);
  is(`${g} is ${y}/${m}/${d}`, toJalali(new Date(`${g}T12:00:00`)), { y, m, d });
}
is("Esfand 1403 is a leap month", jalaliMonthDays(1403, 12), 30);
is("Esfand 1405 is not", jalaliMonthDays(1405, 12), 29);

let off = 0;
for (let i = 0; i < 365 * 120; i++) {
  const day = new Date(1960, 0, 1 + i);
  const j = toJalali(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12));
  if (ymd(fromJalali(j.y, j.m, j.d)) !== ymd(day)) off++;
}
is("120 years of days go there and back", off, 0);

/* ----------------------------------------------------- the turn of the year */
// the published times, in Tehran (UTC+3:30)
const TURNS: [number, string][] = [
  [1400, "2021-03-20T13:07:28+03:30"],
  [1401, "2022-03-20T19:03:26+03:30"],
  [1402, "2023-03-21T00:54:28+03:30"],
  [1403, "2024-03-20T06:36:26+03:30"],
  [1404, "2025-03-20T12:31:30+03:30"],
  [1405, "2026-03-20T18:15:59+03:30"],
];
for (const [y, when] of TURNS) {
  const gap = Math.round((yearTurn(y) - Date.parse(when)) / 1000);
  is(`${y} begins at ${when.slice(0, 19)} (${gap}s apart)`, Math.abs(gap) < 60, true);
}

/* ------------------------------------------------------- what comes next -- */
const base: CountdownDate = {
  id: "x", kind: "birthday", name: "Sara", calendar: "jalali", year: null, month: 1, day: 1, yearly: true, added: 0,
};
const at = (s: string) => new Date(s).getTime();
const next = (over: Partial<CountdownDate>, now: string) => {
  const u = nextOf({ ...base, ...over }, at(now));
  return u && [ymd(u.at), u.days, u.here, u.years];
};
is("a Jalali birthday later this year", next({ year: 1370, month: 10, day: 15 }, "2026-12-12T14:00"), ["2027-01-05", 24, false, 35]);
is("a Jalali birthday already past", next({ year: 1370, month: 7, day: 15 }, "2026-12-12T14:00"), ["2027-10-07", 299, false, 36]);
is("a birthday today", next({ year: 1370, month: 9, day: 21 }, "2026-12-12T23:59"), ["2026-12-12", 0, true, 35]);
is("a birthday tomorrow, a minute before", next({ month: 9, day: 22 }, "2026-12-12T23:59"), ["2026-12-13", 1, false, null]);
is("30 Esfand in a year without one", next({ month: 12, day: 30 }, "2026-12-12T14:00"), ["2027-03-20", 98, false, null]);
is("29 February in a year without one", next({ calendar: "gregorian", month: 2, day: 29, year: 2000 }, "2026-12-12T14:00"), ["2027-02-28", 78, false, 27]);
is("29 February in a year with one", next({ calendar: "gregorian", month: 2, day: 29, year: 2000 }, "2028-01-01T09:00"), ["2028-02-29", 59, false, 28]);
is("a one-time date ahead", next({ kind: "date", yearly: false, calendar: "gregorian", year: 2027, month: 6, day: 1 }, "2026-12-12T14:00"), ["2027-06-01", 171, false, null]);
is("a one-time date gone by", next({ kind: "date", yearly: false, calendar: "gregorian", year: 2026, month: 12, day: 11 }, "2026-12-12T00:01"), null);
is("a birth later this very year makes no age", next({ year: 1405, month: 10, day: 1 }, "2026-12-12T14:00"), ["2026-12-22", 10, false, null]);

const nowruz = (now: number) => upcoming({ nowruz: true, dates: [] }, now)[0];
const turn = yearTurn(1406);
is("Nowruz 1406 is the next one", nowruz(at("2026-12-12T14:00")).years, 1406);
is("it is still 1406 a second before", [nowruz(turn - 1000).years, nowruz(turn - 1000).here, nowruz(turn - 1000).days], [1406, false, 0]);
is("and it is here a second after", [nowruz(turn + 1000).years, nowruz(turn + 1000).here], [1406, true]);
is("it lasts through 1 Farvardin", [nowruz(fromJalali(1406, 1, 1).getTime() + 23 * 3_600_000).years, nowruz(fromJalali(1406, 1, 1).getTime() + 23 * 3_600_000).here], [1406, true]);
is("then the next one is counted", [nowruz(fromJalali(1406, 1, 2).getTime()).years, nowruz(fromJalali(1406, 1, 2).getTime()).here], [1407, false]);
is("its last day is counted to the second", [isFinal(nowruz(turn - 3_600_000), turn - 3_600_000), isFinal(nowruz(turn - 2 * 86_400_000), turn - 2 * 86_400_000)], [true, false]);
is("a wait starts at nothing and ends full", [Math.round(waited(nowruz(yearTurn(1405) + 2 * 86_400_000), yearTurn(1405) + 2 * 86_400_000) * 100), waited(nowruz(turn + 1), turn + 1)], [1, 1]);
is("soonest first", upcoming({ nowruz: true, dates: [{ ...base, id: "a", month: 2 }, { ...base, id: "b", month: 10 }] }, at("2026-12-12T14:00")).map((u) => u.id), ["b", "nowruz", "a"]);

console.log(failed ? `${failed} failed` : "all passed");
if (failed) process.exit(1);
