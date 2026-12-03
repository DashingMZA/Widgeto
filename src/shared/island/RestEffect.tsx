import { memo, type CSSProperties } from "react";
import type { IslandEffect } from "@/shared/types/settings";

/** A small seeded generator, so the scene looks the same every time it is drawn. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How many of each moving thing a scene has: few enough to cost next to nothing. */
const COUNT: Record<Exclude<IslandEffect, "none" | "ocean">, number> = {
  snow: 16,
  rain: 14,
  embers: 10,
  fireflies: 7,
};

/**
 * One particle's numbers, as CSS variables: where across it starts, how big,
 * how bright, how long a pass takes, how far it drifts. Delays are negative so
 * the scene is already under way when it appears, not starting from empty.
 */
function particles(effect: keyof typeof COUNT) {
  const rnd = seeded(effect.length * 7919);
  const n = COUNT[effect];
  return Array.from({ length: n }, (_, i) => {
    const t =
      effect === "rain" ? 0.55 + rnd() * 0.35 : effect === "snow" ? 3.2 + rnd() * 3 : effect === "embers" ? 2.2 + rnd() * 1.8 : 4 + rnd() * 4;
    return {
      // spread evenly, then jittered, so they never bunch up at one end
      "--x": `${((i + 0.2 + rnd() * 0.6) / n) * 100}%`,
      "--y": `${35 + rnd() * 55}%`,
      "--s": effect === "rain" ? `${5 + rnd() * 5}px` : `${1 + rnd() * 1.6}px`,
      "--o": `${0.35 + rnd() * 0.55}`,
      "--t": `${t.toFixed(2)}s`,
      "--d": `${(-rnd() * t).toFixed(2)}s`,
      "--dx": `${((rnd() - 0.5) * (effect === "fireflies" ? 26 : effect === "rain" ? 4 : 12)).toFixed(1)}px`,
      "--dy": `${((rnd() - 0.5) * 12).toFixed(1)}px`,
    } as CSSProperties;
  });
}

/**
 * A little scene along the bottom of the resting island: snow settling on its
 * lower edge, rain with ripples, an ocean, embers or fireflies. Drawn behind
 * the island's content and clipped by its shape; styles in island-rest.css.
 */
export const RestEffect = memo(function RestEffect({ effect, on }: { effect: IslandEffect; on: boolean }) {
  if (effect === "none") return null;
  return (
    <div className="island-fx" data-fx={effect} data-on={on || undefined} aria-hidden>
      {effect === "ocean" ? (
        <>
          <s />
          <s />
          <s />
        </>
      ) : (
        <>
          {particles(effect).map((style, i) => (
            <i key={i} style={style} />
          ))}
          {effect === "rain" &&
            particles("embers").slice(0, 5).map((style, i) => <u key={i} style={style} />)}
          <b />
        </>
      )}
    </div>
  );
});
