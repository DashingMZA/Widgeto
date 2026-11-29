import { useMemo, useState } from "react";
import { Search, Star, X } from "lucide-react";
import { useApp } from "@/app/manager/store";
import { configOf } from "@/shared/widgets/config";
import type { WidgetKind } from "@/shared/types/widget";
import {
  MARKET_ITEMS,
  QUOTES,
  localName,
  marketItem,
  type MarketGroup,
} from "@/shared/markets/catalogue";
import { Picker, Segmented, Toggle } from "@/app/manager/ui";
import { Field } from "../Field";
import { useT } from "@/app/manager/i18n";

const MAX = 8;

export function MarketsPanel({ kind }: { kind: WidgetKind }) {
  const t = useT();
  const stored = useApp((s) => s.widgets.find((w) => w.kind === kind)?.config);
  const setConfig = useApp((s) => s.setConfig);
  const c = configOf("markets", stored);
  const [group, setGroup] = useState<MarketGroup>("crypto");
  const [query, setQuery] = useState("");

  const set = (patch: Partial<typeof c>) => setConfig(kind, patch);

  const toggle = (sym: string) => {
    const has = c.symbols.includes(sym);
    if (has && c.symbols.length === 1) return; // never empty
    if (!has && c.symbols.length >= MAX) return;
    set({ symbols: has ? c.symbols.filter((s) => s !== sym) : [...c.symbols, sym] });
  };
  const lead = (sym: string) => set({ symbols: [sym, ...c.symbols.filter((s) => s !== sym)] });

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MARKET_ITEMS.filter((i) =>
      q
        ? i.symbol.toLowerCase().includes(q) || i.en.toLowerCase().includes(q) || i.fa.includes(q)
        : i.group === group,
    );
  }, [group, query]);

  const rial = c.quote === "IRT" || c.quote === "IRR";

  return (
    <>
      <Field
        label={t("Show prices in")}
        hint={rial ? t("Open-market rate, from Nobitex.") : t("Every row is converted to this currency.")}
      >
        <Picker
          value={c.quote}
          onChange={(quote) => set({ quote })}
          options={QUOTES.map((q) => ({ value: q.code, label: `${localName(q, q.code)} · ${q.code}` }))}
        />
      </Field>

      <Field
        label={t("Watchlist")}
        hint={t("Up to eight. The starred one leads the tile — click another to lead with it.")}
        stack
      >
        <div className="flex flex-wrap gap-1">
          {c.symbols.map((sym, i) => (
            <span
              key={sym}
              className="flex items-center gap-1 rounded-full py-0.5 ps-2.5 pe-1 text-[11px] font-semibold"
              style={
                i === 0
                  ? { background: "var(--accent)", color: "#fff" }
                  : { background: "rgba(255,255,255,0.08)", color: "var(--color-ink-100)" }
              }
            >
              <button
                onClick={() => lead(sym)}
                title={i === 0 ? t("Leads the tile") : t("Lead with this")}
                className="flex items-center gap-1"
              >
                {i === 0 && <Star size={10} className="fill-current" />}
                {sym}
              </button>
              <button
                onClick={() => toggle(sym)}
                disabled={c.symbols.length === 1}
                title={t("Remove")}
                className="grid size-4 place-items-center rounded-full opacity-60 hover:opacity-100 disabled:opacity-20"
              >
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
      </Field>

      <div className="flex flex-col gap-2 pb-2">
        <div className="flex items-center gap-2">
          <Segmented
            layoutId="markets-group"
            value={group}
            onChange={(g) => {
              setGroup(g);
              setQuery("");
            }}
            options={[
              { value: "crypto", label: t("Crypto") },
              { value: "metal", label: t("Gold") },
              { value: "fiat", label: t("Currencies") },
            ]}
          />
          <label className="field flex h-8 min-w-0 flex-1 items-center gap-1.5 text-[12px]">
            <Search size={12} className="shrink-0 text-ink-500" />
            <input
              dir="auto"
              className="min-w-0 flex-1 bg-transparent outline-none"
              placeholder={t("Search")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        <div className="flex max-h-36 flex-wrap content-start gap-1 overflow-y-auto">
          {shown.length === 0 && <div className="py-2 text-[11.5px] text-ink-500">{t("Nothing matches.")}</div>}
          {shown.map((i) => {
            const on = c.symbols.includes(i.symbol);
            const full = !on && c.symbols.length >= MAX;
            return (
              <button
                key={i.symbol}
                onClick={() => toggle(i.symbol)}
                disabled={full}
                title={localName(marketItem(i.symbol), i.symbol)}
                className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] transition-colors disabled:opacity-30"
                style={
                  on
                    ? { background: "var(--accent)", color: "#fff" }
                    : { background: "rgba(255,255,255,0.06)", color: "var(--color-ink-300)" }
                }
              >
                <span className="font-semibold">{i.symbol}</span>
                <span className="opacity-70">{localName(i, i.symbol)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <Field label={t("Layout")}>
        <Segmented
          layoutId="markets-layout"
          value={c.layout}
          onChange={(layout) => set({ layout })}
          options={[
            { value: "featured", label: t("Featured") },
            { value: "list", label: t("List") },
          ]}
        />
      </Field>
      <Field label={t("Change over")}>
        <Segmented
          layoutId="markets-period"
          value={c.period}
          onChange={(period) => set({ period })}
          options={[
            { value: "24h", label: t("24 hours") },
            { value: "7d", label: t("7 days") },
          ]}
        />
      </Field>
      <Field label={t("Price chart")} hint={t("A sparkline for crypto and gold.")}>
        <Toggle checked={c.chart} onChange={(chart) => set({ chart })} />
      </Field>
      <Field label={t("Short numbers")} hint={t("18.1B instead of 18,140,000,000.")}>
        <Toggle checked={c.compact} onChange={(compact) => set({ compact })} />
      </Field>
      {c.layout === "featured" && (
        <Field label={t("Cycle the lead")} hint={t("Step through the watchlist every few seconds.")}>
          <Toggle checked={c.rotate} onChange={(rotate) => set({ rotate })} />
        </Field>
      )}
    </>
  );
}
