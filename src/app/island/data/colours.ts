import { useSyncExternalStore } from "react";
import { parseHex } from "@/shared/colour/convert";

/** The colours picked and the palettes kept, remembered on this PC. */
export interface Colours {
  /** newest first */
  picks: string[];
  palettes: string[][];
}

const KEY = "widgeto.colours";
const MAX_PICKS = 24;
const MAX_PALETTES = 24;

function load(): Colours {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Colours>;
    const clean = (list: unknown) =>
      Array.isArray(list) ? list.filter((c): c is string => typeof c === "string" && !!parseHex(c)) : [];
    return {
      picks: clean(raw.picks).slice(0, MAX_PICKS),
      palettes: (Array.isArray(raw.palettes) ? raw.palettes : [])
        .map(clean)
        .filter((p) => p.length)
        .slice(0, MAX_PALETTES),
    };
  } catch {
    return { picks: [], palettes: [] };
  }
}

let now: Colours | null = null;
const heard = new Set<() => void>();

const get = () => (now ??= load());

function set(next: Colours) {
  now = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* kept for as long as the island is up */
  }
  heard.forEach((f) => f());
}

export function addPick(hex: string) {
  const c = parseHex(hex);
  if (!c) return;
  const { picks, palettes } = get();
  set({ palettes, picks: [c, ...picks.filter((p) => p !== c)].slice(0, MAX_PICKS) });
}

const same = (a: string[], b: string[]) => a.join() === b.join();

/** Keep a palette, or let go of one already kept. */
export function togglePalette(colours: string[]) {
  const { picks, palettes } = get();
  const has = palettes.some((p) => same(p, colours));
  set({
    picks,
    palettes: has ? palettes.filter((p) => !same(p, colours)) : [colours, ...palettes].slice(0, MAX_PALETTES),
  });
}

export const isKept = (c: Colours, colours: string[]) => c.palettes.some((p) => same(p, colours));

const listen = (f: () => void) => {
  heard.add(f);
  return () => heard.delete(f);
};

export const useColours = () => useSyncExternalStore(listen, get);
