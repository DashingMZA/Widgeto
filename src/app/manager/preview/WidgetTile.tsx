import { memo, type ReactNode } from "react";
import type { WidgetKind } from "@/shared/types/widget";
import { configOf, paintsGround } from "@/shared/widgets/config";
import { upcoming, waited } from "@/shared/countdown/next";
import { PetArt } from "@/shared/pet/PetArt";
import { SkyScene } from "@/shared/weather/SkyScene";
import { SkyGlyph } from "@/shared/weather/SkyGlyph";
import { skyLabel } from "@/shared/i18n/weather";
import { lookOf } from "@/shared/widgets/kinds";
import { digits } from "@/shared/i18n/format";
import { cn } from "@/app/manager/ui";
import { useLang } from "@/shared/i18n/t";

/** The tile size a corner radius is quoted against: a medium widget. */
const BASE = 216;

/**
 * A widget drawn small: the same ground, shape and accent its tile has on the
 * desktop, with a still face in place of live data. This is where the user's
 * colours show in the manager.
 */
export const WidgetTile = memo(function WidgetTile({
  kind,
  size,
  accent,
  theme,
  radius = 30,
  alpha = 1,
  blur = false,
  config,
  clock24h = true,
  unit = "C",
  className,
}: {
  kind: WidgetKind;
  /** px, square */
  size: number;
  accent: string;
  theme?: "dark" | "light";
  /** as on a medium widget; scaled down with the tile */
  radius?: number;
  alpha?: number;
  blur?: boolean;
  config?: Record<string, unknown>;
  clock24h?: boolean;
  unit?: "C" | "F";
  className?: string;
}) {
  useLang();
  const look = lookOf(kind);
  // a tile that paints its own sky is always made for white type
  const painted = paintsGround(kind, config);
  const ground = painted ? "dark" : (theme ?? look.theme);
  const circle = look.shape === "circle";
  return (
    <span
      className={cn("relative isolate block shrink-0 overflow-hidden", ground === "dark" ? "text-white" : "text-[#0a0a0b]", className)}
      style={{
        width: size,
        height: size,
        borderRadius: circle ? "50%" : (radius * size) / BASE,
        background: `color-mix(in srgb, var(--tile-${ground}) ${alpha * 100}%, transparent)`,
        backdropFilter: blur && alpha < 0.98 ? "blur(8px)" : undefined,
        // @ts-expect-error custom property
        "--accent": accent,
      }}
      aria-hidden
    >
      {painted && <SkyScene scene="clear" sky="day" opacity={alpha} />}
      <svg viewBox="0 0 100 100" width={size} height={size} direction="ltr" className="relative block" fill="currentColor">
        {FACE[kind]({ config, clock24h, unit, ground })}
      </svg>
    </span>
  );
});

interface FaceProps {
  config?: Record<string, unknown>;
  clock24h: boolean;
  unit: "C" | "F";
  ground: "dark" | "light";
}

const ACCENT = "var(--accent)";

function Text({ x, y, size, weight = 620, dim, anchor, fill, children }: {
  x: number;
  y: number;
  size: number;
  weight?: number;
  dim?: number;
  anchor?: "middle" | "end";
  fill?: string;
  children: ReactNode;
}) {
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fontWeight={weight}
      textAnchor={anchor}
      opacity={dim}
      fill={fill}
      letterSpacing={size > 14 ? "-0.04em" : undefined}
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      {children}
    </text>
  );
}

/** The row of upright ticks System and Power share. */
function Ticks({ y, h, value, n = 18 }: { y: number; h: number; value: number; n?: number }) {
  const on = Math.round(value * n);
  const step = 72 / n;
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const edge = i === on - 1;
        const hh = edge ? h : i < on ? h * 0.6 : h * 0.36;
        return (
          <rect
            key={i}
            x={14 + i * step}
            y={y + h - hh}
            width={step * 0.6}
            height={hh}
            rx={0.8}
            fill={edge ? ACCENT : undefined}
            opacity={edge ? 1 : i < on ? 0.55 : 0.16}
          />
        );
      })}
    </>
  );
}

const RAD = Math.PI / 180;

const FACE: Record<WidgetKind, (p: FaceProps) => ReactNode> = {
  clock: ({ config }) => {
    const c = configOf("clock", config);
    return (
      <>
        {Array.from({ length: 12 }, (_, i) => {
          const s = Math.sin(i * 30 * RAD);
          const k = -Math.cos(i * 30 * RAD);
          return (
            <line
              key={i}
              x1={50 + s * 39}
              y1={50 + k * 39}
              x2={50 + s * 44}
              y2={50 + k * 44}
              stroke="currentColor"
              strokeWidth={i % 3 ? 1.4 : 2.6}
              strokeLinecap="round"
              opacity={i % 3 ? 0.35 : 0.9}
            />
          );
        })}
        <g stroke="currentColor" strokeLinecap="round">
          <line x1="50" y1="50" x2="34" y2="34" strokeWidth="4" />
          <line x1="50" y1="50" x2="73" y2="31" strokeWidth="3" />
        </g>
        {c.showSeconds && (
          <line x1="50" y1="50" x2="55" y2="84" stroke={ACCENT} strokeWidth="1.6" strokeLinecap="round" />
        )}
        <circle cx="50" cy="50" r="3.4" fill={ACCENT} />
      </>
    );
  },

  weather: ({ unit, config }) => configOf("weather", config).style === "sky" ? (
    <>
      <g transform="translate(10 9)"><SkyGlyph icon="sun" night={false} size={12} /></g>
      <text x="25" y="18.4" fontSize="9" fontWeight="500">{skyLabel("clear", false)}</text>
      <g className="sky-numeral">
        <text x="10" y="87.5" fontSize="39" letterSpacing="-0.02em">{digits(unit === "C" ? 22 : 72)}</text>
        <text x="90" y="77" fontSize="8.8" textAnchor="end" opacity="0.85">{digits(unit === "C" ? 27 : 81)}°</text>
        <text x="90" y="87.5" fontSize="8.8" textAnchor="end" opacity="0.85">{digits(unit === "C" ? 19 : 66)}°</text>
      </g>
      <circle cx="55.6" cy="63.4" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </>
  ) : (
    <>
      <circle cx="72" cy="27" r="10" fill={ACCENT} />
      <Text x={14} y={66} size={34}>{digits(unit === "C" ? 22 : 72)}°</Text>
      <rect x="14" y="76" width="40" height="5" rx="2.5" opacity="0.5" />
      <rect x="58" y="76" width="18" height="5" rx="2.5" opacity="0.25" />
    </>
  ),

  system: () => (
    <>
      <Text x={14} y={40} size={30}>
        {digits(38)}
        <tspan fontSize="16" opacity="0.5">%</tspan>
      </Text>
      <Ticks y={50} h={20} value={0.45} />
      <rect x="14" y="80" width="22" height="5" rx="2.5" opacity="0.4" />
      <rect x="62" y="80" width="24" height="5" rx="2.5" opacity="0.8" />
    </>
  ),

  calendar: () => (
    <>
      <Text x={14} y={36} size={24}>{digits(14)}</Text>
      <rect x="62" y="22" width="24" height="5" rx="2.5" fill={ACCENT} />
      {Array.from({ length: 21 }, (_, i) => (
        <circle
          key={i}
          cx={17 + (i % 7) * 11}
          cy={54 + Math.floor(i / 7) * 14}
          r={i === 9 ? 4.6 : 2.6}
          fill={i === 9 ? ACCENT : undefined}
          opacity={i === 9 ? 1 : i < 9 ? 0.22 : 0.5}
        />
      ))}
    </>
  ),

  tasks: () => (
    <>
      <Text x={14} y={32} size={18}>{digits("2/3")}</Text>
      {[50, 67, 84].map((y, i) => (
        <g key={y}>
          {i < 2 ? (
            <circle cx="18.5" cy={y - 2} r="5" fill={ACCENT} />
          ) : (
            <circle cx="18.5" cy={y - 2} r="4.2" fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.5" />
          )}
          <rect x="30" y={y - 4.5} width={[42, 34, 50][i]} height="5" rx="2.5" opacity={i < 2 ? 0.28 : 0.8} />
        </g>
      ))}
    </>
  ),

  music: () => (
    <>
      <rect x="14" y="14" width="38" height="38" rx="9" opacity="0.16" />
      <path d="M29 42V25l12-3v15" fill="none" stroke={ACCENT} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="26" cy="42" r="3.6" fill={ACCENT} />
      <circle cx="38" cy="38" r="3.6" fill={ACCENT} />
      <rect x="14" y="62" width="46" height="5.5" rx="2.75" opacity="0.85" />
      <rect x="14" y="71" width="30" height="4.5" rx="2.25" opacity="0.4" />
      <rect x="14" y="83" width="72" height="3.4" rx="1.7" opacity="0.16" />
      <rect x="14" y="83" width="30" height="3.4" rx="1.7" fill={ACCENT} />
    </>
  ),

  notes: ({ config }) => {
    const step = 8 + configOf("notes", config).fontSize * 0.45;
    return (
      <>
        {[62, 72, 54, 66, 30].map((w, i) => {
          const y = 18 + i * step;
          return y > 84 ? null : (
            <rect key={i} x="14" y={y} width={w} height={step * 0.4} rx={step * 0.2} opacity={i ? 0.42 : 0.9} />
          );
        })}
      </>
    );
  },

  pomodoro: ({ config }) => (
    <>
      <circle cx="50" cy="50" r="34" fill="none" stroke="currentColor" strokeWidth="6" opacity="0.14" />
      <circle
        cx="50"
        cy="50"
        r="34"
        fill="none"
        stroke={ACCENT}
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray="140 214"
        transform="rotate(-90 50 50)"
      />
      <Text x={50} y={57} size={21} anchor="middle">{digits(configOf("pomodoro", config).focusMin)}</Text>
    </>
  ),

  markets: ({ config }) => {
    const c = configOf("markets", config);
    return (
      <>
        <Text x={14} y={27} size={13} dim={0.6}>{c.symbols[0] ?? "BTC"}</Text>
        <Text x={14} y={47} size={19}>{digits(c.compact ? "68.4K" : "68,412")}</Text>
        {c.chart && (
          <path
            d="M14 78 L24 70 L33 74 L44 62 L54 67 L65 58 L75 61 L86 54"
            fill="none"
            stroke={ACCENT}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        <rect x="14" y="85" width="26" height="4" rx="2" opacity="0.3" />
      </>
    );
  },

  launcher: () => (
    <>
      {Array.from({ length: 9 }, (_, i) => (
        <rect
          key={i}
          x={16 + (i % 3) * 25}
          y={16 + Math.floor(i / 3) * 25}
          width="18"
          height="18"
          rx="5.5"
          fill={i === 4 ? ACCENT : undefined}
          opacity={i === 4 ? 1 : 0.2}
        />
      ))}
    </>
  ),

  network: () => (
    <>
      <Text x={14} y={34} size={22}>
        {digits("4.2")}
        <tspan fontSize="11" opacity="0.5" dx="3">MB</tspan>
      </Text>
      <path d="M14 82V70l10-8 10 6 11-16 10 9 11-5 10-9 10 6V82Z" fill={ACCENT} opacity="0.22" />
      <path
        d="M14 70l10-8 10 6 11-16 10 9 11-5 10-9 10 6"
        fill="none"
        stroke={ACCENT}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),

  pet: ({ config }) => {
    const { species, hue } = configOf("pet", config);
    return (
      <g transform="translate(9 9) scale(0.82)">
        <PetArt species={species} hue={hue} />
      </g>
    );
  },

  battery: () => (
    <>
      <Text x={14} y={40} size={30}>
        {digits(82)}
        <tspan fontSize="16" opacity="0.5">%</tspan>
      </Text>
      <Ticks y={56} h={28} value={0.82} />
    </>
  ),

  countdown: ({ config }) => {
    const next = upcoming(configOf("countdown", config), Date.now())[0];
    return (
      <>
        <circle cx="17.5" cy="20" r="3.5" fill={ACCENT} />
        <rect x="25" y="17.5" width="38" height="5" rx="2.5" opacity="0.8" />
        <Text x={14} y={62} size={34}>{digits(next ? next.days : 30)}</Text>
        <rect x="14" y="71" width="30" height="5" rx="2.5" opacity="0.4" />
        <rect x="14" y="83" width="72" height="3" rx="1.5" opacity="0.18" />
        <rect x="14" y="83" width={next ? Math.max(4, 72 * waited(next, Date.now())) : 40} height="3" rx="1.5" fill={ACCENT} />
      </>
    );
  },
};
