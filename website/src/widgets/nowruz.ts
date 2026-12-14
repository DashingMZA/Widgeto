/**
 * The moment the Jalali year turns: the March equinox, when the sun crosses
 * the equator. It is worked out rather than looked up, so it is there for any
 * year and needs no network.
 *
 * The method is Jean Meeus, Astronomical Algorithms, chapter 27: good to
 * under a minute for this century, and the time is shown to the minute.
 */

/** amplitude, phase and speed of each periodic term (table 27.C) */
const TERMS = [
  [485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112],
  [156, 73.14, 45036.886], [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906],
  [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678], [50, 21.02, 2281.226],
  [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328],
  [17, 288.79, 4562.452], [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848],
  [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074],
] as const;

const cos = (deg: number) => Math.cos((deg * Math.PI) / 180);

/** How far clocks run behind the even time the method works in, in seconds; it drifts by well under one a year. */
const DELTA_T = 69.2;
const UNIX_EPOCH_JD = 2_440_587.5;

/** When Jalali year `y` begins, in ms since the epoch. */
export function yearTurn(y: number): number {
  const k = (y + 621 - 2000) / 1000;
  const mean = 2_451_623.80984 + 365_242.37404 * k + 0.05169 * k ** 2 - 0.00411 * k ** 3 - 0.00057 * k ** 4;
  const t = (mean - 2_451_545) / 36_525;
  const w = 35_999.373 * t - 2.47;
  const stretch = 1 + 0.0334 * cos(w) + 0.0007 * cos(2 * w);
  const sum = TERMS.reduce((s, [a, b, c]) => s + a * cos(b + c * t), 0);
  const jd = mean + (0.00001 * sum) / stretch;
  return Math.round((jd - UNIX_EPOCH_JD) * 86_400_000 - DELTA_T * 1000);
}
