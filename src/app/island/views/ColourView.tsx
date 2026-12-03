import { Bookmark, Check, Copy, Pipette } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { copyText } from "@/shared/ipc/capture";
import { contrast, formats, inkOn, parseHex } from "@/shared/colour/convert";
import {
  blend, exportPalette, harmony, mix, partners, shades, HARMONIES, type PaletteFormat,
} from "@/shared/colour/palette";
import { isTauri } from "@/shared/lib/env";
import { fmtNumber } from "@/shared/i18n/format";
import { addPick, isKept, togglePalette, useColours } from "../data/colours";
import { useT } from "../i18n";
import { Slider } from "./parts";
import { ViewHeader, type CapturePanelProps } from "./CapturePanel";

const HARMONY_LABEL = {
  complementary: "Complementary",
  analogous: "Analogous",
  triadic: "Triadic",
  split: "Split",
  tetradic: "Tetradic",
  monochrome: "Monochrome",
} as const;

const TABS = [
  { id: "palette", label: "Palettes" },
  { id: "shades", label: "Shades" },
  { id: "mix", label: "Mix" },
  { id: "kept", label: "Saved" },
] as const;

const EXPORTS: { id: PaletteFormat; label: string }[] = [
  { id: "hex", label: "HEX" },
  { id: "css", label: "CSS" },
  { id: "json", label: "JSON" },
];

async function copy(text: string) {
  if (isTauri()) await copyText(text);
  else await navigator.clipboard?.writeText(text);
}

/** A picked colour: its values, palettes from it, and what it mixes well with. */
export function ColourView({ setView, cap, onFocusChange }: CapturePanelProps) {
  const t = useT();
  const kept = useColours();
  const [hex, setHex] = useState(kept.picks[0] ?? "#3b82f6");
  // a fresh pick is what the panel is about now
  const newest = kept.picks[0];
  const last = useRef(newest);
  useEffect(() => {
    if (newest && newest !== last.current) setHex(newest);
    last.current = newest;
  }, [newest]);

  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("palette");
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    if (!said) return;
    const id = setTimeout(() => setSaid(null), 1400);
    return () => clearTimeout(id);
  }, [said]);
  const take = (text: string) => void copy(text).then(() => setSaid(text), () => {});

  return (
    <div className="flex h-full flex-col gap-2">
      <ViewHeader title={t("Colour")} onBack={() => setView("home")}>
        <button className="island-mini island-mini-lg" onClick={() => void cap.colour(true)}>
          <Pipette size={12} />
          {t("Pick")}
        </button>
      </ViewHeader>

      <Current hex={hex} setHex={setHex} said={said} take={take} onFocusChange={onFocusChange} />

      {kept.picks.length > 0 && (
        <div className="flex h-[18px] shrink-0 gap-1 overflow-hidden" role="list" aria-label={t("Recent picks")}>
          {kept.picks.map((c) => (
            <button
              key={c}
              role="listitem"
              title={c.toUpperCase()}
              aria-label={c.toUpperCase()}
              className="size-[18px] shrink-0 rounded-[5px] shadow-[inset_0_0_0_1px_rgba(255,255,255,.16)]"
              style={{ background: c, outline: c === hex ? "2px solid #fff" : undefined, outlineOffset: -2 }}
              onClick={() => setHex(c)}
            />
          ))}
        </div>
      )}

      <div className="flex shrink-0 gap-1">
        {TABS.map((x) => (
          <button key={x.id} className={`island-mini ${tab === x.id ? "is-on" : ""}`} onClick={() => setTab(x.id)}>
            {t(x.label)}
          </button>
        ))}
      </div>

      <div className="island-ask-scroll -me-2 min-h-0 flex-1 overflow-y-auto pe-2">
        {tab === "palette" &&
          HARMONIES.map((h) => (
            <Palette key={h} label={t(HARMONY_LABEL[h])} colours={harmony(hex, h)} onPick={setHex} take={take} said={said} />
          ))}
        {tab === "shades" && <Shades hex={hex} take={take} said={said} onPick={setHex} />}
        {tab === "mix" && <Mix hex={hex} onPick={setHex} take={take} said={said} onFocusChange={onFocusChange} />}
        {tab === "kept" &&
          (kept.palettes.length ? (
            kept.palettes.map((p) => <Palette key={p.join()} colours={p} onPick={setHex} take={take} said={said} />)
          ) : (
            <div className="grid h-full place-items-center text-[11.5px] font-medium text-white/45">
              {t("Bookmark a palette to keep it here")}
            </div>
          ))}
      </div>
    </div>
  );
}

type Take = { said: string | null; take: (text: string) => void };

/* -------------------------------------------------------------- current */

function Current({ hex, setHex, said, take, onFocusChange }: Take & {
  hex: string;
  setHex: (c: string) => void;
  onFocusChange: (f: boolean) => void;
}) {
  const t = useT();
  const all = useMemo(() => formats(hex), [hex]);
  const [draft, setDraft] = useState<string | null>(null);
  const onWhite = contrast(hex, "#ffffff");
  const onBlack = contrast(hex, "#000000");
  const ratio = (n: number) => fmtNumber(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <div className="flex shrink-0 gap-2.5">
      <div
        className="grid h-[64px] w-[76px] shrink-0 place-items-center rounded-2xl shadow-[inset_0_0_0_1px_rgba(255,255,255,.14)]"
        style={{ background: hex, color: inkOn(hex) }}
      >
        <input
          dir="ltr"
          spellCheck={false}
          maxLength={7}
          aria-label={t("Colour")}
          value={draft ?? hex.toUpperCase()}
          className="w-full bg-transparent text-center text-[12px] font-bold outline-none"
          onFocus={() => onFocusChange(true)}
          onChange={(e) => {
            setDraft(e.target.value);
            const c = e.target.value.replace("#", "").length === 6 ? parseHex(e.target.value) : null;
            if (c) setHex(c);
          }}
          onBlur={() => {
            const c = draft === null ? null : parseHex(draft);
            if (c) {
              setHex(c);
              addPick(c);
            }
            setDraft(null);
            onFocusChange(false);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </div>
      <div className="grid min-w-0 flex-1 grid-cols-2 gap-1">
        {Object.entries(all).map(([k, v]) => (
          <button key={k} className="island-value" title={t("Copy")} onClick={() => take(v)}>
            <span className="text-white/35">{k}</span>
            <span dir="ltr" className="min-w-0 flex-1 truncate text-start tabular-nums">
              {k === "HEX" ? v : v.replace(/^\w+\(|\)$/g, "")}
            </span>
            {said === v ? <Check size={10} className="text-[#34d399]" /> : <Copy size={9} className="opacity-30" />}
          </button>
        ))}
        <div className="col-span-2 flex gap-3 text-[9.5px] font-semibold text-white/40">
          <span>{t("On white {n}:1", { n: ratio(onWhite) })}</span>
          <span>{t("On black {n}:1", { n: ratio(onBlack) })}</span>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- palette */

function Palette({ label, colours, onPick, take, said }: Take & {
  label?: string;
  colours: string[];
  onPick: (c: string) => void;
}) {
  const t = useT();
  const all = useColours();
  const saved = isKept(all, colours);
  return (
    <div className="mb-2">
      <div className="mb-1 flex items-center gap-1">
        <span className="flex-1 text-[10.5px] font-semibold text-white/50">{label}</span>
        {EXPORTS.map((x) => {
          const text = exportPalette(colours, x.id);
          return (
            <button
              key={x.id}
              dir="ltr"
              className="island-mini"
              title={t("Copy the palette")}
              onClick={() => take(text)}
            >
              {said === text ? <Check size={10} /> : x.label}
            </button>
          );
        })}
        <button
          className={`island-mini ${saved ? "is-on" : ""}`}
          title={saved ? t("Saved") : t("Save the palette")}
          aria-label={saved ? t("Saved") : t("Save the palette")}
          aria-pressed={saved}
          onClick={() => togglePalette(colours)}
        >
          <Bookmark size={10} className={saved ? "fill-current" : ""} />
        </button>
      </div>
      <Strip colours={colours} onPick={onPick} />
    </div>
  );
}

function Strip({ colours, onPick }: { colours: string[]; onPick: (c: string) => void }) {
  return (
    <div dir="ltr" className="flex h-8 overflow-hidden rounded-xl">
      {colours.map((c, i) => (
        <button
          key={`${c}-${i}`}
          title={c.toUpperCase()}
          className="island-swatch"
          style={{ background: c, color: inkOn(c) }}
          onClick={() => onPick(c)}
        >
          {colours.length <= 6 && c.slice(1).toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function Shades({ hex, take, said, onPick }: Take & { hex: string; onPick: (c: string) => void }) {
  const t = useT();
  const list = useMemo(() => shades(hex), [hex]);
  return (
    <>
      <Palette label={t("Shades")} colours={list.map((s) => s.hex)} onPick={onPick} take={take} said={said} />
      <div dir="ltr" className="grid grid-cols-4 gap-1">
        {list.map((s) => (
          <button key={s.step} className="island-value" onClick={() => take(s.hex.toUpperCase())}>
            <i className="size-3 shrink-0 rounded" style={{ background: s.hex }} />
            <span className={s.base ? "text-white" : "text-white/40"}>{s.step}</span>
            <span className="flex-1 truncate text-end tabular-nums">
              {said === s.hex.toUpperCase() ? "✓" : s.hex.slice(1).toUpperCase()}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ mix */

function Mix({ hex, onPick, take, said, onFocusChange }: Take & {
  hex: string;
  onPick: (c: string) => void;
  onFocusChange: (f: boolean) => void;
}) {
  const t = useT();
  const good = useMemo(() => partners(hex), [hex]);
  const [other, setOther] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0.5);
  const b = other ?? good[0];
  const mixed = mix(hex, b, at);
  return (
    <>
      <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-semibold text-white/50">
        <span className="flex-1">{t("Goes well with")}</span>
        <input
          dir="ltr"
          spellCheck={false}
          maxLength={7}
          placeholder="#RRGGBB"
          aria-label={t("Another colour")}
          value={typed}
          className="island-hex"
          onFocus={() => onFocusChange(true)}
          onBlur={() => onFocusChange(false)}
          onChange={(e) => {
            setTyped(e.target.value);
            const c = parseHex(e.target.value);
            if (c) setOther(c);
          }}
        />
      </div>
      <div dir="ltr" className="mb-2 flex gap-1">
        {good.map((c) => (
          <button
            key={c}
            title={c.toUpperCase()}
            aria-label={c.toUpperCase()}
            className="h-6 flex-1 rounded-lg"
            style={{ background: c, outline: c === b ? "2px solid #fff" : undefined, outlineOffset: -2 }}
            onClick={() => {
              setOther(c);
              setTyped("");
            }}
          />
        ))}
      </div>
      <Palette label={t("Blend")} colours={blend(hex, b, 5)} onPick={onPick} take={take} said={said} />
      <div className="flex items-center gap-2.5">
        <div className="flex-1">
          <Slider label={t("Blend")} value={at} colour={mixed} onChange={setAt} />
        </div>
        <button className="island-value w-[104px]" onClick={() => take(mixed.toUpperCase())}>
          <i className="size-3.5 shrink-0 rounded" style={{ background: mixed }} />
          <span dir="ltr" className="flex-1 text-start tabular-nums">{mixed.toUpperCase()}</span>
          {said === mixed.toUpperCase() ? <Check size={10} className="text-[#34d399]" /> : <Copy size={9} className="opacity-30" />}
        </button>
      </div>
    </>
  );
}
