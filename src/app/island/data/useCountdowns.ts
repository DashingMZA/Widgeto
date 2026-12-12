import { useEffect, useMemo, useRef } from "react";
import type { IslandConfig } from "@/shared/island/protocol";
import { upcoming, type Upcoming } from "@/shared/countdown/next";

const NONE: Upcoming[] = [];

/** Which days were already announced, by id and moment, so a restart does not say it again. */
const TOLD_KEY = "widgeto.countdown.told";

function readTold(): Record<string, number> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(TOLD_KEY) ?? "null");
    return v && typeof v === "object" ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/**
 * What is being counted down to, soonest first, and a call to `onHere` once
 * as each one's day comes. It is worked out again once a minute, and at the
 * very second the soonest arrives: Nowruz begins at any second of the day.
 */
export function useCountdowns(cfg: IslandConfig["countdown"], now: number, allow: boolean, onHere: (u: Upcoming) => void) {
  const soonest = useRef(Infinity);
  const minute = Math.floor(now / 60_000);
  const arrived = now >= soonest.current;
  const list = useMemo(() => {
    const all = cfg ? upcoming(cfg, now) : NONE;
    soonest.current = Math.min(...all.filter((u) => !u.here).map((u) => u.at));
    return all;
    // `now` itself would do this every second
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg, minute, arrived]);

  const hereRef = useRef(onHere);
  hereRef.current = onHere;
  useEffect(() => {
    if (!allow) return;
    const here = list.filter((u) => u.here);
    if (!here.length) return;
    const told = readTold();
    const news = here.filter((u) => told[u.id] !== u.at);
    if (!news.length) return;
    try {
      // only today's are worth remembering
      localStorage.setItem(TOLD_KEY, JSON.stringify(Object.fromEntries(here.map((u) => [u.id, u.at]))));
    } catch {
      /* storage unavailable: it is said again after a restart */
    }
    for (const u of news) hereRef.current(u);
  }, [list, allow]);

  return list;
}
