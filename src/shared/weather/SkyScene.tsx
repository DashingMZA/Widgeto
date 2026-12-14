import type { CSSProperties } from "react";
import type { Weather } from "@/shared/ipc/commands";
import { isNight, type Sky } from "./sky";
import cumulus from "./art/cumulus.webp";
import overcast from "./art/overcast.webp";

/**
 * The weather as a picture of the sky, filling whatever it is put in: a
 * gradient for the hour, with clouds, rain or stars over it. Nothing in it
 * moves, so it costs one paint. Used by the Weather widget and by the
 * manager's previews of it. White type has to stay readable on all of them.
 */

/** Clear air at each hour, as it is behind any cloud. */
const AIR: Record<Sky, string> = {
  day: "linear-gradient(180deg, #17407f 0%, #2a68bd 46%, #5fa6d8 100%)",
  dawn: "linear-gradient(180deg, #2b3f86 0%, #8a67ae 46%, #f0a184 100%)",
  dusk: "linear-gradient(180deg, #1d2160 0%, #6a3f8f 50%, #e07a5f 100%)",
  night: "linear-gradient(180deg, #060a20 0%, #111b47 58%, #27386f 100%)",
};

/** A clear sky is worth more than its gradient: the light comes in from a corner. */
const CLEAR: Record<Sky, string> = {
  day: [
    "radial-gradient(60% 26% at 74% -4%, #ff4b4f 0%, rgba(255, 75, 79, 0) 100%)",
    "radial-gradient(34% 30% at 104% 4%, rgba(255, 176, 140, 0.95) 0%, rgba(255, 176, 140, 0) 100%)",
    "radial-gradient(78% 62% at 88% 14%, #ee4fa6 0%, rgba(226, 88, 178, 0.72) 42%, rgba(160, 110, 205, 0) 100%)",
    "radial-gradient(60% 60% at 104% 66%, rgba(150, 128, 214, 0.85) 0%, rgba(150, 128, 214, 0) 100%)",
    "linear-gradient(192deg, #2d55ae 0%, #2f69bf 42%, #4a98cf 100%)",
  ].join(","),
  dawn: [
    "radial-gradient(80% 46% at 78% 104%, #ffd08a 0%, rgba(255, 168, 118, 0.7) 45%, rgba(255, 150, 120, 0) 100%)",
    "linear-gradient(180deg, #2c4a9a 0%, #8069b4 44%, #e58a8f 82%, #f4a583 100%)",
  ].join(","),
  dusk: [
    "radial-gradient(85% 44% at 22% 106%, #ffae5c 0%, rgba(255, 120, 84, 0.7) 45%, rgba(230, 90, 100, 0) 100%)",
    "linear-gradient(180deg, #171a52 0%, #52348a 44%, #b04a86 78%, #dd6a68 100%)",
  ].join(","),
  night: [
    "radial-gradient(90% 78% at 96% -4%, rgba(104, 128, 220, 0.46) 0%, rgba(104, 128, 220, 0.16) 48%, rgba(104, 128, 220, 0) 100%)",
    "linear-gradient(180deg, #070b24 0%, #121c4c 55%, #2b3a78 100%)",
  ].join(","),
};

/** A lid of cloud takes the colour of what is above it, and lets less through the worse it is. */
const LID: Record<"overcast" | "fog" | "rain" | "snow" | "storm", { tint: string; show: number }> = {
  overcast: { tint: "linear-gradient(180deg, #43587a, #7590b0)", show: 0.8 },
  fog: { tint: "linear-gradient(180deg, #62748c, #93a4b5)", show: 0.5 },
  rain: { tint: "linear-gradient(180deg, #263a57, #4c6c8f)", show: 0.75 },
  snow: { tint: "linear-gradient(180deg, #55739c, #93b1d0)", show: 0.6 },
  storm: { tint: "linear-gradient(180deg, #161c33, #3e4968)", show: 0.8 },
};

type Scene = "clear" | "fair" | "clouds" | keyof typeof LID;

export function sceneFor(w: Pick<Weather, "icon" | "condition">): Scene {
  const said = w.condition.toLowerCase();
  switch (w.icon) {
    case "sun":
      return "clear";
    case "part":
      return said === "mainly clear" ? "fair" : "clouds";
    case "cloud":
      return said === "overcast" ? "overcast" : "clouds";
    default:
      return w.icon;
  }
}

const fill: CSSProperties = { position: "absolute", inset: 0 };
const cover = (src: string): CSSProperties => ({
  ...fill, backgroundImage: `url(${src})`, backgroundSize: "cover", backgroundPosition: "center",
});

/** The light cloud is seen in, laid over it and nothing else; by day it is white. */
const CLOUD_LIGHT: Record<Sky, string | null> = {
  day: null,
  dawn: "linear-gradient(200deg, #ffd9c9, #f3a7a6)",
  dusk: "linear-gradient(200deg, #c98ad0, #ec7f86 55%, #d9685f)",
  night: "linear-gradient(200deg, #5d74b8, #35447f)",
};

/** The same scatter every time, so a repaint never shuffles the rain. */
const scatter = (n: number, seed: number) =>
  Array.from({ length: n }, (_, i) => {
    const r = (k: number) => {
      const v = Math.sin((i + 1) * 12.9898 * k + seed) * 43758.5453;
      return v - Math.floor(v);
    };
    return [r(1) * 104 - 2, r(2.3) * 104 - 2, r(3.7)] as const;
  });
const STARS = scatter(46, 4);
const DROPS = scatter(44, 9);
const FLAKES = scatter(40, 2);

const Over = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" style={{ ...fill, width: "100%", height: "100%" }}>
    {children}
  </svg>
);

export function SkyScene({ scene, sky, opacity = 1, mirrored }: {
  scene: Scene;
  sky: Sky;
  opacity?: number | string;
  /** turned about, so the clouds keep clear of type that starts from the right */
  mirrored?: boolean;
}) {
  const night = isNight(sky) && sky !== "dusk";
  const lid = scene === "clear" || scene === "fair" || scene === "clouds" ? null : LID[scene];
  return (
    <div aria-hidden style={{ ...fill, overflow: "hidden", borderRadius: "inherit", opacity, transform: mirrored ? "scaleX(-1)" : undefined }}>
      <div style={{ ...fill, background: lid ? lid.tint : scene === "clouds" ? AIR[sky] : CLEAR[sky] }} />

      {sky === "night" && !lid && (
        <Over>
          {STARS.map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y * 0.78} r={0.16 + r * 0.36} fill="#fff" opacity={0.3 + r * 0.6} />
          ))}
        </Over>
      )}

      {/* a glint where the light crosses the glass */}
      {scene === "clear" && sky === "day" && (
        <div
          style={{
            position: "absolute", left: "77%", top: "33%", width: "16%", height: "5%", borderRadius: "50%",
            transform: "rotate(-38deg)", filter: "blur(2px)", opacity: 0.7,
            background: "linear-gradient(90deg, rgba(120,220,255,0.9), rgba(255,255,255,0.95) 35%, rgba(255,214,150,0.8) 65%, rgba(255,120,180,0))",
          }}
        />
      )}

      {(scene === "clouds" || scene === "fair") && (
        <div
          style={{
            ...cover(cumulus),
            isolation: "isolate",
            ...(scene === "fair" ? { transform: "translate(24%, 26%)", opacity: 0.62 } : { opacity: 0.92 }),
          }}
        >
          {CLOUD_LIGHT[sky] && (
            <div
              style={{
                ...fill, background: CLOUD_LIGHT[sky], mixBlendMode: "multiply",
                WebkitMask: `url(${cumulus}) center / cover`, mask: `url(${cumulus}) center / cover`,
              }}
            />
          )}
        </div>
      )}

      {lid && (
        <>
          <div style={{ ...cover(overcast), opacity: lid.show, mixBlendMode: "soft-light" }} />
          <div style={{ ...cover(overcast), opacity: lid.show * 0.34 }} />
          {scene === "fog" && (
            <div style={{ ...fill, background: "linear-gradient(180deg, transparent 18%, rgba(226,234,242,0.4) 46%, rgba(226,234,242,0.1) 62%, rgba(226,234,242,0.34) 84%, transparent)" }} />
          )}
          {scene === "storm" && (
            <div style={{ ...fill, background: "radial-gradient(46% 40% at 80% 40%, rgba(196,206,255,0.62), rgba(150,160,240,0.2) 55%, transparent)" }} />
          )}
        </>
      )}
      {scene === "storm" && (
        <Over>
          <path d="M80 8 72 27l7-1.6L69 47l19-25.4-7.6 1.7L86.6 8Z" transform="translate(25 23) scale(0.68)" fill="#fff" opacity="0.8" />
        </Over>
      )}
      {(scene === "rain" || scene === "storm") && (
        <Over>
          {DROPS.map(([x, y, r], i) => (
            <line
              key={i} x1={x} y1={y} x2={x - 1.5 - r} y2={y + 5.5 + r * 4.5}
              stroke="#dcecff" strokeWidth={0.28 + r * 0.3} strokeLinecap="round" opacity={0.16 + r * 0.3}
            />
          ))}
        </Over>
      )}
      {scene === "snow" && (
        <Over>
          {FLAKES.map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={0.4 + r * 0.95} fill="#fff" opacity={0.35 + r * 0.5} />
          ))}
        </Over>
      )}

      {lid && (night || sky === "dusk") && (
        <div style={{ ...fill, background: "#060a1e", opacity: night ? 0.56 : 0.28 }} />
      )}
      {/* a little shade under the numerals, whatever is behind them */}
      <div style={{ ...fill, background: "linear-gradient(200deg, transparent 40%, rgba(8, 24, 58, 0.2))" }} />
    </div>
  );
}
