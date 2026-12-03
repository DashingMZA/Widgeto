import { useEffect, useState } from "react";

/** The release this page was written for, shown until GitHub answers (or if it never does). */
export const VERSION = "0.6.0";

export interface Stats {
  stars: number;
  downloads: number;
  version: string;
}

const API = "https://api.github.com/repos/Mxqius/Widgeto";
const KEY = "widgeto-site-github";
/** GitHub lets a visitor ask 60 times an hour, so one answer is kept for an hour. */
const TTL = 60 * 60 * 1000;

let pending: Promise<Stats | null> | null = null;

function cached(): Stats | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const { at, stats } = JSON.parse(raw) as { at: number; stats: Stats };
    return Date.now() - at < TTL ? stats : null;
  } catch {
    return null;
  }
}

async function fetchStats(): Promise<Stats | null> {
  try {
    const [repo, releases] = await Promise.all([
      fetch(API).then((r) => (r.ok ? r.json() : Promise.reject(r.status))),
      fetch(`${API}/releases?per_page=100`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))),
    ]);
    // count the installers only: the updater fetches its manifest and signatures every few hours
    let downloads = 0;
    for (const rel of releases as { assets: { name: string; download_count: number }[] }[]) {
      for (const a of rel.assets) if (/\.(exe|msi)$/i.test(a.name)) downloads += a.download_count;
    }
    const latest = (releases as { tag_name: string; draft: boolean; prerelease: boolean }[]).find((r) => !r.draft && !r.prerelease);
    const stats: Stats = {
      stars: repo.stargazers_count ?? 0,
      downloads,
      version: latest ? latest.tag_name.replace(/^v/, "") : VERSION,
    };
    try {
      localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), stats }));
    } catch {
      /* no storage: ask again next visit */
    }
    return stats;
  } catch {
    return null;
  }
}

/** Live stars, installer downloads and the latest version from GitHub; null until they arrive. */
export function useGithub(): Stats | null {
  const [stats, setStats] = useState<Stats | null>(cached);
  useEffect(() => {
    if (stats) return;
    pending ??= fetchStats();
    let alive = true;
    pending.then((s) => alive && s && setStats(s));
    return () => {
      alive = false;
    };
  }, [stats]);
  return stats;
}
