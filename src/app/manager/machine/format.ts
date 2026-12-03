import { digits, t } from "@/app/manager/i18n";

/** A size in memory or on a disk. */
export function size(n: number) {
  if (n >= 1024 ** 4) return t("{n} TB", { n: round(n / 1024 ** 4) });
  if (n >= 1024 ** 3) return t("{n} GB", { n: round(n / 1024 ** 3) });
  if (n >= 1024 ** 2) return t("{n} MB", { n: round(n / 1024 ** 2) });
  return t("{n} KB", { n: Math.round(n / 1024) });
}

/** One decimal below a hundred, and none when it would be a zero. */
const round = (v: number) => (v >= 100 ? Math.round(v) : +v.toFixed(1));

export function rate(bytes: number) {
  if (bytes >= 1024 ** 3) return t("{n} GB/s", { n: round(bytes / 1024 ** 3) });
  if (bytes >= 1024 ** 2) return t("{n} MB/s", { n: round(bytes / 1024 ** 2) });
  return t("{n} KB/s", { n: Math.round(bytes / 1024) });
}

/** How fast a network connection is, which is counted in bits and thousands. */
export function link(bits: number) {
  if (bits >= 1e9) return t("{n} Gbps", { n: round(bits / 1e9) });
  return t("{n} Mbps", { n: Math.round(bits / 1e6) });
}

export const pct = (v: number) => digits(`${Math.round(v)}%`);
export const mhz = (v: number) => t("{n} GHz", { n: digits((v / 1000).toFixed(2)) });
export const degrees = (v: number) => `${digits(Math.round(v))}°C`;

export function duration(secs: number) {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d) return t("{d} d {h} h", { d, h });
  if (h) return t("{h} h {m} min", { h, m });
  return t("{m} min", { m });
}
