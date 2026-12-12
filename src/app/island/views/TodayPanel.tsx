import {
  AlarmClock, BatteryCharging, BatteryMedium, Cake, CalendarHeart, ChevronDown, CloudOff, Droplets, Hourglass, MapPin, MapPinOff,
  RotateCw, Sprout, Sunrise, Sunset, WifiOff, X,
} from "lucide-react";
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import type { BatteryStats, Weather } from "@/shared/ipc/commands";
import type { Reminder } from "@/shared/widgets/inbox";
import { whenLabel } from "@/shared/reminders/label";
import { fmtDate } from "@/shared/i18n/format";
import { conditionLabel } from "@/shared/i18n/weather";
import { moonAge, moonPhase, type MoonPhase, type Sky } from "@/shared/weather/sky";
import { since, type WeatherProblem } from "@/shared/weather/problem";
import { isFinal, type Upcoming } from "@/shared/countdown/next";
import { clockLeft, daysLabel, greetingOf, titleOf, whenOf } from "@/shared/countdown/label";
import { clock } from "../lib/format";
import { WeatherGlyph } from "./glyphs";
import { digits, useT } from "../i18n";

type T = ReturnType<typeof useT>;

/** Days ahead "Next days" shows. */
const DAYS = 4;
/** Today's reminders listed before the rest are counted instead. */
const REMINDERS = 3;
/** Countdowns listed with the days ahead. */
const COUNTDOWNS = 2;
const DAY_MS = 86_400_000;

/** A local day as the forecast writes it: 2026-12-11. */
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Today's forecast and the days after it, found by their dates where they
 * have them, so a forecast fetched yesterday still lines up with today.
 */
export function splitForecast(w: Weather | undefined, now: Date) {
  const all = w?.forecast ?? [];
  if (!all.some((d) => d.date)) return { today: all[0], ahead: all.slice(1, 1 + DAYS) };
  const key = dayKey(now);
  return { today: all.find((d) => d.date === key), ahead: all.filter((d) => d.date && d.date > key).slice(0, DAYS) };
}

/*
 * Today is as tall as what it has to show: the date, the sky card, the days
 * ahead while they are opened, and what is left to remember today. These
 * are the heights the island makes room for (island units); the layout
 * below keeps to them.
 */
const CHROME = 68; // the tab strip and the panel's padding
const GAP = 10;
const HEAD = 24;
const CARD = 150;
const NOTICE = 72;
const DAYS_ROW = 78;
const LIST_HEAD = 20;
const ROW = 26;
const MORE = 16;
const MIN = 150;

/** Reminders still to come before midnight. */
export const remindersToday = (list: Reminder[], now: number) => {
  const end = new Date(now).setHours(24, 0, 0, 0);
  return list.filter((r) => r.at < end);
};

/** How the weather is doing, beyond the reading itself. */
export interface WeatherStatus {
  /** why there is nothing to show */
  problem: WeatherProblem | null;
  /** when what is shown was fetched, if nothing newer could be had */
  behind: number | null;
  online: boolean;
  retrying: boolean;
  retry: () => void;
}

export interface TodayFacts {
  weather: boolean;
  /** there is no weather, and a card says why */
  notice: boolean;
  /** the days ahead are opened and there are some */
  days: boolean;
  reminders: number;
  /** countdowns listed, which is only with the days ahead open */
  countdowns: number;
}

export function todayFacts(
  weather: Weather | undefined,
  reminders: Reminder[],
  now: number,
  more: boolean,
  problem: WeatherProblem | null = null,
  countdowns = 0,
): TodayFacts {
  return {
    weather: !!weather,
    notice: !weather && !!problem,
    days: more && splitForecast(weather, new Date(now)).ahead.length > 0,
    // with the days ahead open, the reminders for them come along
    reminders: (more ? reminders : remindersToday(reminders, now)).length,
    countdowns: more ? Math.min(countdowns, COUNTDOWNS) : 0,
  };
}

/** How tall the open island is on Today. */
export function todayHeight(f: TodayFacts): number {
  const shown = Math.min(f.reminders, REMINDERS);
  return Math.max(
    MIN,
    CHROME +
      HEAD +
      (f.weather ? GAP + CARD : 0) +
      (f.notice ? GAP + NOTICE : 0) +
      (f.days ? GAP + DAYS_ROW : 0) +
      (shown ? GAP + LIST_HEAD + shown * ROW + (f.reminders > shown ? MORE : 0) : 0) +
      (f.countdowns ? GAP + LIST_HEAD + f.countdowns * ROW : 0),
  );
}

export interface TodayPanelProps {
  now: Date;
  h24: boolean;
  weather?: Weather;
  status: WeatherStatus;
  sky: Sky;
  calm: boolean;
  temp: (c: number) => string;
  battery?: BatteryStats;
  reminders: Reminder[];
  onCancelReminder: (id: string) => void;
  /** what is being counted down to, soonest first */
  countdowns: Upcoming[];
  /** the days ahead, shown under the card */
  more: boolean;
  onMore: (more: boolean) => void;
}

/**
 * Today, and only today: the date, the sky as it is where the weather is (the
 * sun or the moon on its way across), and what is left to remember before
 * midnight. The days ahead open under the card on request.
 */
export function TodayPanel(p: TodayPanelProps) {
  const t = useT();
  const { now, h24, weather, temp } = p;
  // today's reminders; with the days ahead open, every one still to come,
  // so a reminder for later in the week can still be seen and cancelled here
  const ahead = p.more;
  const due = ahead ? p.reminders : remindersToday(p.reminders, now.getTime());
  const listed = due.slice(0, REMINDERS);
  const left = due.length - listed.length;
  const days = splitForecast(weather, now).ahead;
  const soonest = p.countdowns[0] as Upcoming | undefined;
  const counting = ahead ? p.countdowns.slice(0, COUNTDOWNS) : [];

  const head = (
    <div className="flex shrink-0 items-center gap-2" style={{ height: HEAD }}>
      <span className="text-[10.5px] font-bold tracking-[0.08em] uppercase" style={{ color: weather ? undefined : "var(--accent)" }}>
        {fmtDate(now, { weekday: "long" })}
      </span>
      <span className="truncate text-[13px] font-bold text-white">{fmtDate(now, { day: "numeric", month: "long" })}</span>
      <span className="ms-auto" />
      {!weather && p.battery?.present && <BatteryChip battery={p.battery} />}
      {soonest && !ahead && <CountdownChip u={soonest} now={now.getTime()} h24={h24} />}
      {(days.length > 0 || soonest) && (
        <button
          type="button"
          className={`island-sky-more ${p.more ? "is-on" : ""}`}
          aria-expanded={p.more}
          onClick={() => p.onMore(!p.more)}
        >
          {p.more ? t("Hide next days") : t("Next days")}
          <ChevronDown size={11} />
        </button>
      )}
    </div>
  );
  // with nothing under it, the sky runs down to the island's own bottom edge
  const last = !(p.more && days.length > 0) && listed.length === 0 && counting.length === 0;

  return (
    <div className="flex h-full flex-col" style={{ gap: GAP }}>
      {weather ? (
        <SkyCard weather={weather} status={p.status} sky={p.sky} now={now.getTime()} h24={h24} calm={p.calm} temp={temp} head={head} last={last} />
      ) : (
        head
      )}

      {!weather && p.status.problem && <WeatherNotice problem={p.status.problem} status={p.status} />}

      {p.more && days.length > 0 && (
        <div className="island-fc grid shrink-0 grid-cols-4" style={{ height: DAYS_ROW }}>
          {days.map((d, i) => (
            <div
              key={d.date ?? d.day}
              className="island-fc-day"
              style={{ "--d": `${i * 45}ms` } as CSSProperties}
              title={d.condition ? conditionLabel(d.condition) : undefined}
            >
              <span className="text-[10.5px] font-semibold text-white/50">
                {d.date ? fmtDate(new Date(`${d.date}T12:00:00`), { weekday: "long" }) : d.day}
              </span>
              <WeatherGlyph icon={d.icon} size={18} />
              <span className="text-[12px] font-bold tabular-nums text-white">
                {temp(d.hiC)}
                <span className="font-semibold text-white/40"> {temp(d.loC)}</span>
              </span>
              <span className="flex h-3 items-center gap-0.5 text-[9.5px] font-semibold tabular-nums text-[#93c5fd]">
                {d.rainPct != null && d.rainPct >= 20 && (
                  <>
                    <Droplets size={9} />
                    {digits(`${d.rainPct}%`)}
                  </>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {(listed.length > 0 || counting.length > 0) && (
        // scaled up, the island can run out of window before it runs out of list
        <div className="-mx-1.5 flex min-h-0 flex-col overflow-y-auto px-1.5" style={{ gap: GAP }}>
          {listed.length > 0 && (
            <section className="flex shrink-0 flex-col" aria-label={t("Reminders")}>
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-white/40" style={{ height: LIST_HEAD }}>
                <AlarmClock size={11} style={{ color: "#fbbf24" }} />
                {ahead ? t("Coming up") : t("Later today")}
              </div>
              {listed.map((r, i) => (
                <div key={r.id} className="island-today-rem group/rem" style={{ height: ROW, "--d": `${80 + i * 50}ms` } as CSSProperties}>
                  <span className="island-today-rem-time">{whenLabel(r.at, h24, now)}</span>
                  <span dir="auto" className="min-w-0 flex-1 truncate text-start text-[11.5px] font-semibold text-white/75">
                    {r.text}
                  </span>
                  <button
                    type="button"
                    title={t("Cancel reminder")}
                    aria-label={t("Cancel reminder")}
                    onClick={() => p.onCancelReminder(r.id)}
                    className="island-music-act opacity-0 transition-opacity group-hover/rem:opacity-100 focus-visible:opacity-100"
                    style={{ width: 20, height: 20 }}
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
              {left > 0 && (
                <div className="text-[10.5px] font-semibold text-white/35" style={{ height: MORE, lineHeight: `${MORE}px` }}>
                  {t("and {n} more", { n: digits(left) })}
                </div>
              )}
            </section>
          )}

          {counting.length > 0 && (
            <section className="flex shrink-0 flex-col" aria-label={t("Counting down")}>
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-white/40" style={{ height: LIST_HEAD }}>
                <Hourglass size={11} style={{ color: "var(--accent)" }} />
                {t("Counting down")}
              </div>
              {counting.map((u, i) => {
                const Glyph = COUNT_GLYPH[u.kind];
                return (
                  <div key={u.id} className="island-today-rem" style={{ height: ROW, "--d": `${120 + i * 50}ms` } as CSSProperties}>
                    <Glyph size={12} className="mx-1 shrink-0 text-white/55" />
                    <span className="min-w-0 truncate text-[11.5px] font-semibold text-white/75"><bdi>{titleOf(u)}</bdi></span>
                    <span className="min-w-0 flex-1 truncate text-[10.5px] font-semibold text-white/35">{whenOf(u, h24)}</span>
                    <span className="shrink-0 pe-1 text-[11px] font-bold tabular-nums text-white/85">{leftLabel(u, now.getTime())}</span>
                  </div>
                );
              })}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

const COUNT_GLYPH = { nowruz: Sprout, birthday: Cake, date: CalendarHeart } as const;

/** Days to go; hours, minutes and seconds over Nowruz's last day. */
const leftLabel = (u: Upcoming, now: number) => (isFinal(u, now) ? clockLeft(u.at - now) : daysLabel(u));

/** The soonest countdown, beside the date: what it is and how long is left. */
function CountdownChip({ u, now, h24 }: { u: Upcoming; now: number; h24: boolean }) {
  const Glyph = COUNT_GLYPH[u.kind];
  return (
    <span className="island-count-chip" title={whenOf(u, h24)}>
      <Glyph size={11} className="shrink-0" />
      <span className="min-w-0 truncate opacity-75"><bdi>{u.here && u.kind === "nowruz" ? greetingOf(u) : titleOf(u)}</bdi></span>
      {!(u.here && u.kind === "nowruz") && <span className="shrink-0 tabular-nums">{leftLabel(u, now)}</span>}
    </span>
  );
}

/** In the sky's place when there is no weather: what is wrong, and what to do. */
function WeatherNotice({ problem, status }: { problem: WeatherProblem; status: WeatherStatus }) {
  const t = useT();
  const Glyph = problem === "offline" ? WifiOff : problem === "place" ? MapPinOff : CloudOff;
  const title =
    problem === "offline" ? t("You’re offline") : problem === "place" ? t("City not found") : t("Weather unavailable");
  const body =
    problem === "offline"
      ? t("Weather returns when you’re back online.")
      : problem === "place"
        ? t("Check the spelling or pick another city.")
        : t("Check your internet, VPN or proxy.");

  return (
    <div className="island-wx-notice" style={{ height: NOTICE }}>
      <span className="island-wx-badge" aria-hidden>
        <Glyph size={18} />
      </span>
      <div role="status" className="min-w-0 flex-1">
        <div className="text-[13px] font-bold text-white">{title}</div>
        <div className="mt-0.5 text-[11px] leading-snug font-semibold text-white/50">{body}</div>
      </div>
      {/* asking again cannot find a city that is not there */}
      {problem !== "place" && (
        <button type="button" className="island-wx-retry" disabled={status.retrying} onClick={status.retry}>
          <RotateCw size={11} className={status.retrying ? "animate-spin" : undefined} />
          {status.retrying ? t("Trying…") : t("Try again")}
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- the sky -- */

/** The open island's width: the sky runs from one side of it to the other. */
const W = 528;
/** How far the sky reaches past the panel's padding: up under the tabs, and down to the island's edge. */
const BLEED_TOP = 12;
const BLEED_BOTTOM = 16;
/** The arc: a wide half-ellipse rising out of the bottom edge, its ends just out of sight. */
const RX = 252;
const RY = 176;
const DROP = 58;

/** A point on the arc, from just under the left edge (0) to just under the right (1). */
const along = (f: number, h: number) => {
  const a = Math.PI * (0.93 - 0.86 * Math.min(1.04, Math.max(-0.04, f)));
  return { x: W / 2 + RX * Math.cos(a), y: h + DROP - RY * Math.sin(a) };
};

/** 0 to 1 once, eased, as the card first shows: the sun rises to where it is. */
function useIntro(ms: number, calm: boolean) {
  const [k, setK] = useState(calm ? 1 : 0);
  useEffect(() => {
    if (calm) return setK(1);
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const x = Math.min(1, (t - t0) / ms);
      setK(1 - Math.pow(1 - x, 3));
      if (x < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // once, as it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return k;
}

function moonName(t: T, p: MoonPhase) {
  switch (p) {
    case "new": return t("New moon");
    case "waxingCrescent": return t("Waxing crescent");
    case "firstQuarter": return t("First quarter");
    case "waxingGibbous": return t("Waxing gibbous");
    case "full": return t("Full moon");
    case "waningGibbous": return t("Waning gibbous");
    case "lastQuarter": return t("Last quarter");
    case "waningCrescent": return t("Waning crescent");
  }
}

/**
 * The sky, as part of the island rather than a card on it: it runs from one
 * side of the island to the other and rises out of its black under the tabs.
 * Blue by day, amber at sunrise and in the evening, black at night, greyer
 * under cloud. The sun (or the moon, at night) rides the arc across as the
 * hours go by; rain and snow fall across it. On it: the date, what the hour
 * is called, the weather in a word, the temperature, and the day's details.
 */
function SkyCard({ weather: w, status, sky, now, h24, calm, temp, head, last }: {
  weather: Weather;
  status: WeatherStatus;
  sky: Sky;
  now: number;
  h24: boolean;
  calm: boolean;
  temp: (c: number) => string;
  /** the date row, which sits on the sky */
  head: ReactNode;
  /** nothing under it: run down to the island's bottom edge */
  last: boolean;
}) {
  const t = useT();
  const today = splitForecast(w, new Date(now)).today;
  const clearish = w.icon === "sun" || w.icon === "part";
  const night = sky === "night";
  const h = BLEED_TOP + HEAD + GAP + CARD + (last ? BLEED_BOTTOM : 0);

  // the sun's times for today, moved on a day once they have gone by
  let rise: number | null = null;
  let set: number | null = null;
  if (w.sunrise != null && w.sunset != null && w.sunset > w.sunrise) {
    const shift = Math.max(0, Math.floor((now - w.sunrise) / DAY_MS)) * DAY_MS;
    rise = w.sunrise + shift;
    set = w.sunset + shift;
  }
  // how far across: the sun through the day, the moon through the night
  let f = 0.5;
  if (rise != null && set != null) {
    if (!night) {
      f = (now - rise) / (set - rise);
      // at dawn and dusk the sun is held just over the horizon, low in its corner
      if (sky === "dawn" || sky === "dusk") f = Math.min(0.92, Math.max(0.08, f));
    } else {
      const from = now > set ? set : set - DAY_MS;
      const to = now > set ? rise + DAY_MS : rise;
      f = (now - from) / (to - from);
    }
  }
  const next = rise == null || set == null ? null : now < rise ? rise : now < set ? set : rise + DAY_MS;

  const age = moonAge(now);
  // before or after the sun is highest where the weather is (this PC's clock without sun times)
  const morning = rise != null && set != null ? now < (rise + set) / 2 : new Date(now).getHours() < 12;
  const title =
    sky === "dawn" ? t("Sunrise") : sky === "dusk" ? t("Evening") : night ? t("Night") : morning ? t("Morning") : t("Day");
  const subtitle =
    (sky === "dawn" || sky === "dusk") && clearish
      ? t("Golden hour")
      : night && clearish
        ? moonName(t, moonPhase(age))
        : conditionLabel(w.condition);
  // said after it when the reading is an old one
  const ago = status.behind == null ? null : since(status.behind, now);
  const when = ago && (ago.unit === "min" ? t("{n} min ago", { n: ago.n }) : t("{n} h ago", { n: ago.n }));
  const stale = when && (status.online ? t("Updated {ago}", { ago: when }) : t("Offline · {ago}", { ago: when }));

  // it rises from the horizon to where it is as the sky first shows
  const k = useIntro(1300, calm);
  const at = along(-0.04 + (f + 0.04) * k, h);
  const arc = `M ${W / 2 - RX} ${h + DROP} A ${RX} ${RY} 0 0 1 ${W / 2 + RX} ${h + DROP}`;
  const rise2 = (d: number) => ({ "--d": `${d}ms` }) as CSSProperties;
  // the island draws a second copy while it warms up; each keeps its own ids
  const id = useId().replace(/:/g, "");

  return (
    <div
      className="island-sky"
      data-sky={sky}
      data-wx={w.icon}
      data-last={last || undefined}
      data-calm={calm || undefined}
      style={{ height: h, margin: `-${BLEED_TOP}px -16px ${last ? -BLEED_BOTTOM : 0}px` }}
    >
      <div className="island-sky-bg" aria-hidden>
        <svg viewBox={`0 0 ${W} ${h}`} width={W} height={h}>
          <defs>
            <radialGradient id={`${id}-orb`}>
              <stop offset="0%" stopColor="var(--orb)" stopOpacity="0.85" />
              <stop offset="32%" stopColor="var(--orb)" stopOpacity="0.32" />
              <stop offset="100%" stopColor="var(--orb)" stopOpacity="0" />
            </radialGradient>
            <clipPath id={`${id}-moon`}>
              <circle cx={at.x} cy={at.y} r="9" />
            </clipPath>
          </defs>
          {/* the path across the sky: a soft band with a fine line along it, drawn in as it opens */}
          <path d={arc} pathLength={1} className="island-sky-band" />
          <path d={arc} pathLength={1} className="island-sky-line" />
          <g className="island-sky-body">
            <circle cx={at.x} cy={at.y} r="52" fill={`url(#${id}-orb)`} className="island-sky-glow" />
            {night ? <MoonDisc x={at.x} y={at.y} age={age} clip={`${id}-moon`} /> : <circle cx={at.x} cy={at.y} r="9" className="island-sky-sun" />}
          </g>
        </svg>
        {/* clouds, rain, snow and stars, as the weather calls for */}
        <div className="island-sky-fx">
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} style={{ "--i": i } as CSSProperties} />
          ))}
        </div>
      </div>

      <div
        className="island-sky-text"
        style={{ padding: `${BLEED_TOP}px 16px ${last ? BLEED_BOTTOM + 12 : 12}px`, gap: GAP }}
      >
        <div className="island-sky-rise" style={rise2(0)}>{head}</div>
        <div className="flex items-start justify-between gap-3">
          <div className="island-sky-rise min-w-0" style={rise2(70)}>
            <div className="text-[18px] leading-tight font-bold tracking-tight">{title}</div>
            <div className="mt-0.5 truncate text-[11.5px] font-semibold opacity-75">
              {subtitle}
              {stale && ` · ${stale}`}
            </div>
          </div>
          <div className="island-sky-rise shrink-0 text-end" style={rise2(120)}>
            <div className="text-[26px] leading-none font-semibold tracking-tight tabular-nums">{temp(w.tempC)}</div>
            <div className="mt-1 flex items-center justify-end gap-1 text-[10px] font-semibold opacity-70">
              <MapPin size={9} className="shrink-0" />
              <span dir="auto" className="max-w-28 truncate">{w.place}</span>
            </div>
          </div>
        </div>
        {/* across the bottom middle: the arc rises out of the corners, so the sun never sits on it */}
        <div className="island-sky-facts island-sky-rise" style={rise2(240)}>
          {today && <span>{t("H {hi} · L {lo}", { hi: temp(today.hiC), lo: temp(today.loC) })}</span>}
          <span>{t("Feels {n}", { n: temp(w.feelsC) })}</span>
          {today?.rainPct != null && today.rainPct >= 20 && (
            <span>
              <Droplets size={10} /> {digits(`${today.rainPct}%`)}
            </span>
          )}
          {subtitle !== conditionLabel(w.condition) && <span>{conditionLabel(w.condition)}</span>}
          {next != null && (
            <span>
              {next === set ? <Sunset size={11} /> : <Sunrise size={11} />}
              {clock(new Date(next), h24)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** The moon, lit as much as it is tonight: a disc with its shadow slid across it. */
function MoonDisc({ x, y, age, clip }: { x: number; y: number; age: number; clip: string }) {
  const r = 9;
  // waxing, the shadow slides off to the left; waning, it comes back from the right
  const off = age < 0.5 ? -(age / 0.5) * 2 * r : ((1 - age) / 0.5) * 2 * r;
  return (
    <g>
      <circle cx={x} cy={y} r={r} className="island-sky-moon" />
      {/* the dark side, faintly lit by the earth, so a thin crescent still reads as a moon */}
      <circle cx={x + off} cy={y} r={r} clipPath={`url(#${clip})`} fill="#2a2e3d" opacity="0.82" />
    </g>
  );
}

function BatteryChip({ battery }: { battery: BatteryStats }) {
  const t = useT();
  return (
    <span
      className="flex shrink-0 items-center gap-1 rounded-full bg-white/8 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-white/75"
      title={battery.charging ? t("Charging") : t("Battery")}
    >
      {battery.charging ? <BatteryCharging size={12} className="text-[#4ade80]" /> : <BatteryMedium size={12} />}
      {digits(`${Math.round(battery.percent)}%`)}
    </span>
  );
}
