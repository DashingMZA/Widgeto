import { useId, useState } from "react";
import { ArrowDown, ArrowUp, TrendingDown, TrendingUp, Zap } from "lucide-react";
import { useDrift, useHistory, useNow } from "../lib/hooks";
import { SkyGlyph } from "./sky/SkyGlyph";
import { SkyScene, type Scene, type Sky, type WeatherIcon } from "./sky/SkyScene";
import { Pad, Stat, TickMeter } from "./ui";

/* ---------------------------------------------------------------- weather -- */

const FORECAST: { scene: Scene; icon: WeatherIcon; label: string; temp: number; hi: number; lo: number }[] = [
  { scene: "clouds", icon: "part", label: "Partly cloudy", temp: 16, hi: 21, lo: 13 },
  { scene: "clear", icon: "sun", label: "Sunny", temp: 22, hi: 27, lo: 19 },
  { scene: "rain", icon: "rain", label: "Rain", temp: 9, hi: 12, lo: 7 },
  { scene: "storm", icon: "storm", label: "Thunderstorm", temp: 18, hi: 22, lo: 15 },
  { scene: "snow", icon: "snow", label: "Snow", temp: -3, hi: 0, lo: -8 },
];

/** The visitor's own hour, roughly: the app goes by the sun at the place itself. */
const skyNow = (h: number): Sky => (h === 6 ? "dawn" : h === 18 ? "dusk" : h > 6 && h < 18 ? "day" : "night");

/** The Sky design, at the visitor's hour. A click brings the next kind of weather. */
export function WeatherWidget() {
  const [i, setI] = useState(0);
  const sky = skyNow(useNow(60_000).getHours());
  const night = sky === "night" || sky === "dusk";
  const w = FORECAST[i];
  return (
    <div className="relative h-full cursor-pointer text-white" onClick={() => setI((n) => (n + 1) % FORECAST.length)}>
      <SkyScene scene={w.scene} sky={sky} />
      <div className="relative flex h-full flex-col justify-between p-[21px]">
        <div className="flex items-center gap-2 text-[19px] font-medium tracking-[-0.015em]" style={{ textShadow: "0 1px 5px rgb(8 20 50 / 0.28)" }}>
          <SkyGlyph icon={w.icon} night={night} size={25} />
          {night && w.icon === "sun" ? "Clear" : w.label}
        </div>
        <div className="flex items-end justify-between" style={{ textShadow: "0 1px 8px rgb(8 20 50 / 0.3)" }}>
          <span className="sky-numeral flex items-start text-[90px]">
            {w.temp}
            <i className="sky-degree" />
          </span>
          <span className="sky-side text-right text-[19px]">
            <span className="block"><span className="opacity-65">H:</span>{w.hi}°</span>
            <span className="block"><span className="opacity-65">L:</span>{w.lo}°</span>
          </span>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- system -- */

export function SystemWidget() {
  const cpu = useDrift(34, 9, 6, 92, 1100);
  const mem = useDrift(9.4, 0.25, 7.8, 12.6, 2200);
  return (
    <Pad className="justify-between">
      <div>
        <Stat value={Math.round(cpu)} unit="%" size={40} />
        <div className="dim mt-0.5 text-[10.5px] font-semibold">CPU · 16 CORES</div>
      </div>
      <TickMeter value={cpu} height={34} ticks={24} />
      <div className="space-y-1">
        <div className="flex items-baseline justify-between">
          <span className="dim text-[10.5px] font-semibold">MEM</span>
          <span className="numeral text-[13px]">{mem.toFixed(1)}/32G</span>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="dim text-[10.5px] font-semibold">DISK</span>
          <span className="numeral text-[13px]">61%</span>
        </div>
      </div>
    </Pad>
  );
}

/* ---------------------------------------------------------------- markets -- */

/** Rough open-market toman per dollar, for the demo. */
const TOMAN = 299_950;

type Quote = "USD" | "IRT";

function fmt(price: number, quote: Quote) {
  if (quote === "IRT") {
    const t = price * TOMAN;
    return t >= 1e9
      ? `${(t / 1e9).toFixed(2)}B`
      : t >= 1e7
        ? `${(t / 1e6).toFixed(1)}M`
        : Math.round(t).toLocaleString("en");
  }
  // whole dollars once into the thousands, as the real tile shows them
  return `$${price >= 1000 ? Math.round(price).toLocaleString("en") : price.toFixed(2)}`;
}

function Row({ sym, name, price, change, quote }: { sym: string; name: string; price: number; change: number; quote: Quote }) {
  const up = change >= 0;
  return (
    <div className="flex items-baseline justify-between">
      <div>
        <div className="text-[12px] font-semibold">{sym}</div>
        <div className="dim text-[10px]">{name}</div>
      </div>
      <div className="text-right">
        <div className="numeral text-[12px]">{fmt(price, quote)}</div>
        <div className="text-[10px] font-semibold tabular-nums" style={{ color: up ? "#3ddc84" : "#f87171" }}>
          {up ? "+" : ""}
          {change.toFixed(2)}%
        </div>
      </div>
    </div>
  );
}

function Spark({ points, colour }: { points: number[]; colour: string }) {
  const id = `mk${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const lo = Math.min(...points);
  const span = Math.max(...points) - lo || 1;
  const line = points.map((v, i) => `${(i / (points.length - 1)) * 100},${2 + (1 - (v - lo) / span) * 22}`).join(" ");
  return (
    <svg viewBox="0 0 100 26" preserveAspectRatio="none" className="block h-[26px] w-full" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={colour} stopOpacity="0.3" />
          <stop offset="1" stopColor={colour} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,26 ${line} 100,26`} fill={`url(#${id})`} />
      <polyline points={line} fill="none" stroke={colour} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** A walk that leans upward a little, for the chart. */
function walker(start: number, step: number, min: number, max: number) {
  let v = start;
  return () => (v = Math.min(max, Math.max(min, v + (Math.random() - 0.42) * step)));
}

/** Tap the currency to flip between dollars and toman, as the real tile's setting does. */
export function MarketsWidget() {
  const [quote, setQuote] = useState<Quote>("USD");
  const [walk] = useState(() => walker(93_400, 260, 92_000, 95_800));
  const hist = useHistory(28, walk, 1600);
  const btc = hist[hist.length - 1];
  const eth = useDrift(3182, 9, 3120, 3240, 1900);
  const gold = useDrift(3655, 3, 3630, 3680, 2300);
  const pct = ((btc - hist[0]) / hist[0]) * 100;
  const up = pct >= 0;
  const colour = up ? "#3ddc84" : "#f87171";
  return (
    <Pad className="gap-2">
      <div>
        <div className="flex items-center justify-between">
          <span className="dim text-[10px] font-semibold">BTC · Bitcoin</span>
          <button
            onClick={() => setQuote((q) => (q === "USD" ? "IRT" : "USD"))}
            className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors hover:bg-white/20"
            title="Switch currency"
          >
            {quote === "USD" ? "USD" : "TOMAN"}
          </button>
        </div>
        <div className="numeral text-[26px] leading-tight">{fmt(btc, quote)}</div>
        <div className="flex items-center gap-1 text-[11px] font-semibold tabular-nums" style={{ color: colour }}>
          {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
          {up ? "+" : ""}
          {pct.toFixed(2)}%<span className="ml-1 text-[10px] opacity-60">24h</span>
        </div>
        <div className="mt-1.5">
          <Spark points={hist} colour={colour} />
        </div>
      </div>
      <div className="mt-auto space-y-1.5 border-t border-white/10 pt-2">
        <Row sym="ETH" name="Ethereum" price={eth} change={((eth - 3217) / 3217) * 100} quote={quote} />
        <Row sym="G18" name="Gold 18k · gram" price={(gold / 31.1035) * 0.75} change={((gold - 3641) / 3641) * 100} quote={quote} />
      </div>
    </Pad>
  );
}

/* ---------------------------------------------------------------- network -- */

export function NetworkWidget() {
  const down = useHistory(22, () => 0.6 + Math.random() * 4.2, 800);
  const up = useDrift(320, 120, 40, 900, 900);
  const now = down[down.length - 1];
  const peak = Math.max(...down);
  return (
    <Pad className="justify-between">
      <div>
        <Stat value={now.toFixed(1)} unit="MB/s" size={36} />
        <div className="dim mt-0.5 flex items-center gap-1 text-[10.5px] font-semibold">
          <ArrowDown size={11} /> DOWN
        </div>
      </div>
      <div className="flex h-[38px] items-end gap-[2px]">
        {down.map((v, i) => (
          <div
            key={i}
            className="flex-1 rounded-[1px] transition-[height] duration-500"
            style={{
              height: `${Math.max(10, (v / peak) * 100)}%`,
              background: i === down.length - 1 ? "var(--accent)" : "currentColor",
              opacity: i === down.length - 1 ? 1 : 0.2 + (i / down.length) * 0.4,
            }}
          />
        ))}
      </div>
      <div className="flex items-baseline justify-between">
        <span className="dim flex items-center gap-1 text-[10.5px] font-semibold">
          <ArrowUp size={11} /> UP
        </span>
        <span className="numeral text-[13px]">
          {Math.round(up)}
          <span className="dim ml-0.5 text-[10px]">KB/s</span>
        </span>
      </div>
    </Pad>
  );
}

/* ---------------------------------------------------------------- battery -- */

export function BatteryWidget() {
  const pct = useDrift(82, 0.4, 78, 88, 3000);
  return (
    <Pad className="justify-between">
      <div>
        <Stat value={Math.round(pct)} unit="%" size={40} />
        <div className="mt-0.5 flex items-center gap-1 text-[10.5px] font-semibold text-[#4ade80]">
          <Zap size={11} className="fill-current" /> CHARGING · 38 MIN
        </div>
      </div>
      <TickMeter value={pct} height={40} ticks={24} labels={["0", "50", "100"]} />
    </Pad>
  );
}
