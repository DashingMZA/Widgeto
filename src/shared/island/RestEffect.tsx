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
const COUNT: Record<Exclude<IslandEffect, "none" | "ocean" | "weather">, number> = {
  snow: 16,
  rain: 14,
  embers: 10,
  fireflies: 7,
};

/** The beat every particle moves on, a second. */
const BEATS = 30;
/**
 * A pass is a whole number of these, so that every leg of its keyframes, and
 * every step of a leg, falls on the beat (island-rest.css).
 */
const PASS: Record<keyof typeof COUNT, number> = { snow: 10, rain: 1, embers: 10, fireflies: 24 };

/**
 * One particle's numbers, as CSS variables: where across it starts, how big,
 * how bright, how long a pass takes (and how many beats that is), how far it
 * drifts. Delays are negative so the scene is already under way when it
 * appears, not starting from empty.
 */
function particles(effect: keyof typeof COUNT) {
  const rnd = seeded(effect.length * 7919);
  const n = COUNT[effect];
  return Array.from({ length: n }, (_, i) => {
    const t =
      effect === "rain" ? 0.55 + rnd() * 0.35 : effect === "snow" ? 3.2 + rnd() * 3 : effect === "embers" ? 2.2 + rnd() * 1.8 : 4 + rnd() * 4;
    const beats = Math.round((t * BEATS) / PASS[effect]) * PASS[effect];
    return {
      // spread evenly, then jittered, so they never bunch up at one end
      "--x": `${((i + 0.2 + rnd() * 0.6) / n) * 100}%`,
      "--y": `${35 + rnd() * 55}%`,
      "--s": effect === "rain" ? `${5 + rnd() * 5}px` : `${1 + rnd() * 1.6}px`,
      "--o": `${0.35 + rnd() * 0.55}`,
      "--n": beats,
      "--t": `${beats / BEATS}s`,
      "--d": `${-Math.floor(rnd() * beats) / BEATS}s`,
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
export const RestEffect = memo(function RestEffect({ effect, on, w, h, radius }: {
  effect: IslandEffect;
  on: boolean;
  /**
   * The size the island is heading for. Given, the scene is laid out at that
   * size once, from the top left of whatever holds it, and the morphing shape
   * only reveals it, the way the island's views are; left out, it fills the
   * island as it is. Filling a shape that is still moving, everything placed
   * by a share of its size rides the spring: a firefly a third of the way
   * down is dragged down as the island opens and bounces as it settles.
   */
  w?: number;
  h?: number;
  radius?: string;
}) {
  // a preview of the weather's scene, when nothing has said what the sky is doing
  const fx = effect === "weather" ? "rain" : effect;
  if (fx === "none") return null;
  const box: CSSProperties | undefined =
    w === undefined ? undefined : { inset: "auto", top: 0, left: 0, width: w, height: h, borderRadius: radius };
  return (
    <div className="island-fx" data-fx={fx} data-on={on || undefined} style={box} aria-hidden>
      {fx === "ocean" ? (
        <>
          <s />
          <s />
          <s />
        </>
      ) : (
        <>
          {particles(fx).map((style, i) => (
            <i key={i} style={style} />
          ))}
          {fx === "rain" &&
            particles("embers").slice(0, 5).map((style, i) => <u key={i} style={style} />)}
          <b />
        </>
      )}
    </div>
  );
});
