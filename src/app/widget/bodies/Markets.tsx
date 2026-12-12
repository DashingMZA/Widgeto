import { useEffect, useState } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { Pad, Sparkline, Stat } from "../ui";
import { useWidgetConfig } from "../prefs";
import { useMarkets } from "../data/useRemote";
import { percent, price } from "../lib/format";
import { bySize, isSm } from "../lib/scale";
import { usePageVisible } from "../lib/visibility";
import type { WidgetBodyProps } from "./props";
import { useT } from "../i18n";
import type { Asset } from "@/shared/ipc/commands";
import { TILE } from "@/shared/widgets/kinds";
import { getLang } from "@/shared/i18n/locale";
import { localName, marketItem, quoteOf } from "@/shared/markets/catalogue";

const DOWN = "#ff6b6b";

type Period = "24h" | "7d";

const changeOf = (a: Asset, p: Period) => (p === "7d" ? a.change7d : a.change24h);
const sparkOf = (a: Asset, p: Period) => (p === "7d" ? a.spark7d : a.spark24h);
const nameOf = (a: Asset) => localName(marketItem(a.symbol), a.name);

function Change({ value, size = 12, icon }: { value: number | null; size?: number; icon?: boolean }) {
  if (value == null) return <span className="dimmer tabular-nums" style={{ fontSize: size }}>—</span>;
  const up = value >= 0;
  return (
    <span
      className="inline-flex items-center gap-1 font-semibold tabular-nums"
      style={{ fontSize: size, color: up ? "var(--accent)" : DOWN }}
    >
      {icon && (up ? <TrendingUp size={size} /> : <TrendingDown size={size} />)}
      <span dir="ltr">{percent(value)}</span>
    </span>
  );
}

/**
 * Crypto, gold and currencies, priced in whatever the user picked — dollars,
 * toman, euros. "Featured" gives the first symbol the tile with a chart under
 * it; "list" gives every symbol an equal row.
 */
export default function MarketsWidget({ size }: WidgetBodyProps) {
  const t = useT();
  const cfg = useWidgetConfig("markets");
  const { assets, live, quote, rateSource, source } = useMarkets(cfg.symbols, cfg.quote, cfg.refreshSec);
  const q = quoteOf(quote);
  const unit = q.sign ? null : (q.unit?.[getLang()] ?? q.code);
  const period = cfg.period;

  // step the lead through the watchlist
  const [turn, setTurn] = useState(0);
  const visible = usePageVisible();
  const cycling = cfg.layout === "featured" && cfg.rotate && assets.length > 1;
  useEffect(() => {
    if (!cycling || !visible) return;
    const id = setInterval(() => setTurn((n) => n + 1), Math.max(3, cfg.rotateSec) * 1000);
    return () => clearInterval(id);
  }, [cycling, visible, cfg.rotateSec]);
  const start = cycling ? turn % assets.length : 0;
  const rows = [...assets.slice(start), ...assets.slice(0, start)];

  const note = !live
    ? t("sample")
    : source === "stale"
      ? t("last known")
      : rateSource === "official"
        ? t("official rate")
        : null;

  if (!rows.length) return null;
  const pad = bySize(size, 16, 18, 22);
  const inner = TILE[size][0] - pad * 2;

  if (cfg.layout === "list") {
    const count = bySize(size, 4, 5, 6);
    const showSpark = cfg.chart && !isSm(size);
    return (
      <Pad size={size} className="gap-1">
        <div className="dim flex items-center justify-between text-[10.5px] font-semibold">
          <span>{q.sign ? `${q.code} ${q.sign}` : unit}</span>
          <span className="dimmer">{note ?? (period === "7d" ? t("7 days") : t("24 hours"))}</span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col justify-around">
          {rows.slice(0, count).map((a) => {
            const ch = changeOf(a, period);
            const spark = sparkOf(a, period);
            return (
              <div key={a.symbol} className="flex items-center gap-2">
                <div className="w-11 shrink-0 truncate text-[12px] font-bold">{a.symbol}</div>
                <div className="min-w-0 flex-1">
                  {showSpark && spark.length > 1 && (
                    <Sparkline
                      points={spark}
                      height={16}
                      fill={false}
                      colour={(ch ?? 0) >= 0 ? "var(--accent)" : DOWN}
                    />
                  )}
                </div>
                <div className="shrink-0 text-end leading-tight">
                  <div className="numeral text-[12px]">
                    {q.sign}
                    {price(a.price, cfg.compact)}
                  </div>
                  <Change value={ch} size={9.5} />
                </div>
              </div>
            );
          })}
        </div>
      </Pad>
    );
  }

  const lead = rows[0];
  const ch = changeOf(lead, period);
  const spark = sparkOf(lead, period);
  const showSpark = cfg.chart && spark.length > 1;
  const rest = showSpark ? bySize(size, 1, 2, 3) : bySize(size, 2, 3, 4);

  // shrink the headline until it fits the tile: toman prices run long
  const value = `${q.sign ?? ""}${price(lead.price, cfg.compact)}`;
  const unitW = unit ? unit.length * 6.5 + 6 : 0;
  const base = bySize(size, 25, 31, 39);
  const fit = Math.max(13, Math.min(base, Math.floor((inner - unitW) / (value.length * 0.6))));

  return (
    <Pad size={size} className="justify-between">
      <div className="min-w-0">
        <div className="dim flex items-center justify-between gap-2 text-[11px] font-semibold">
          <span className="min-w-0 truncate">
            {lead.symbol}
            {!isSm(size) && <span className="dimmer"> · {nameOf(lead)}</span>}
          </span>
          {note && <span className="dimmer shrink-0">{note}</span>}
        </div>
        <Stat value={value} unit={unit ?? undefined} size={fit} className="mt-0.5" />
        <div className="mt-1 flex items-center gap-1.5">
          <Change value={ch} icon />
          <span className="dimmer text-[10px] font-semibold">{period === "7d" ? t("7d") : t("24h")}</span>
        </div>
        {showSpark && (
          <div className="mt-1.5">
            <Sparkline
              points={spark}
              height={bySize(size, 22, 28, 36)}
              colour={(ch ?? 0) >= 0 ? "var(--accent)" : DOWN}
            />
          </div>
        )}
      </div>

      <div className="space-y-0.5">
        <div className="rule h-px w-full" />
        {rows.slice(1, 1 + rest).map((r) => (
          <div key={r.symbol} className="flex items-center gap-2 py-0.5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12px] font-semibold">{r.symbol}</div>
              {!isSm(size) && <div className="dim truncate text-[10px] font-medium">{nameOf(r)}</div>}
            </div>
            <div className="shrink-0 text-end leading-tight">
              <div className="numeral text-[12px]">
                {q.sign}
                {price(r.price, cfg.compact)}
              </div>
              <Change value={changeOf(r, period)} size={10} />
            </div>
          </div>
        ))}
      </div>
    </Pad>
  );
}
