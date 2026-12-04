import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { fromHsv, parseHex, toHsv } from "./convert";

/**
 * A colour picker drawn in the app's own hand instead of the system dialog:
 * a square for saturation and brightness, a strip for hue, the hex to type
 * into, and a row of colours used lately. Plain React and Tailwind, so every
 * window can carry it; where it pops up from is the caller's business.
 *
 * `onChange` fires on every move of a drag. Anything costly behind it should
 * be throttled by the caller; `onDone` fires once the hand lets go.
 */
export interface ColourPanelLabels {
  area: string;
  hue: string;
  hex: string;
  eyedropper: string;
  recent: string;
}

const RECENT_KEY = "widgeto.colours.recent";
const RECENT_MAX = 8;

export function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((c): c is string => typeof c === "string" && !!parseHex(c)) : [];
  } catch {
    return [];
  }
}

/** Remembers a colour someone settled on, newest first, in the storage every window shares. */
export function rememberColour(hex: string) {
  const c = parseHex(hex);
  if (!c) return;
  const next = [c, ...readRecent().filter((x) => x !== c)].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked: recents are a nicety */
  }
}

type Hsv = [h: number, s: number, v: number];

const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** Chromium's screen eyedropper, where the webview has it. */
type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };
const eyeDropper = () => (globalThis as { EyeDropper?: EyeDropperCtor }).EyeDropper;

export function ColourPanel({
  value,
  onChange,
  onDone,
  labels,
}: {
  value: string;
  onChange: (hex: string) => void;
  onDone?: (hex: string) => void;
  labels: ColourPanelLabels;
}) {
  // Hue and saturation live here, not in the hex: a grey has no hue and black
  // has no saturation, and dragging through either must not lose them.
  const [hsv, setHsv] = useState<Hsv>(() => toHsv(parseHex(value) ?? "#ff4dd8"));
  const shown = fromHsv(...hsv);
  useEffect(() => {
    const v = parseHex(value);
    if (v && v !== fromHsv(...hsv)) setHsv(toHsv(v));
    // only an outside change should re-seed the axes, so `hsv` is left out
  }, [value]);

  const [text, setText] = useState(shown.slice(1).toUpperCase());
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!typing) setText(shown.slice(1).toUpperCase());
  }, [shown, typing]);

  const [recent, setRecent] = useState(readRecent);

  const set = (next: Hsv) => {
    setHsv(next);
    onChange(fromHsv(...next));
  };
  const done = (hex = shown) => {
    rememberColour(hex);
    setRecent(readRecent());
    onDone?.(hex);
  };

  /* ------------------------------------------------------------ dragging -- */

  const drag = (read: (e: { clientX: number; clientY: number }, box: DOMRect) => Hsv) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      el.focus();
      const box = el.getBoundingClientRect();
      let last = read(e, box);
      set(last);
      const move = (ev: PointerEvent) => {
        last = read(ev, box);
        set(last);
      };
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
        done(fromHsv(...last));
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    },
  });

  const area = drag((e, b) => [hsv[0], clamp((e.clientX - b.left) / b.width), 1 - clamp((e.clientY - b.top) / b.height)]);
  const strip = drag((e, b) => [clamp((e.clientX - b.left) / b.width) * 360, hsv[1], hsv[2]]);

  /* ------------------------------------------------------------ keyboard -- */

  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settleTimer.current), []);
  // a run of arrow presses counts as one choice once the keys go quiet
  const nudge = (next: Hsv) => {
    set(next);
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => done(fromHsv(...next)), 600);
  };

  const onAreaKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 0.01;
    const [h, s, v] = hsv;
    const to: Record<string, Hsv> = {
      ArrowLeft: [h, clamp(s - step), v],
      ArrowRight: [h, clamp(s + step), v],
      ArrowUp: [h, s, clamp(v + step)],
      ArrowDown: [h, s, clamp(v - step)],
    };
    if (!to[e.key]) return;
    e.preventDefault();
    nudge(to[e.key]);
  };
  const onStripKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 15 : 1;
    const [h, s, v] = hsv;
    const to: Record<string, number> = {
      ArrowLeft: h - step,
      ArrowDown: h - step,
      ArrowRight: h + step,
      ArrowUp: h + step,
      Home: 0,
      End: 359,
    };
    if (to[e.key] === undefined) return;
    e.preventDefault();
    nudge([(to[e.key] + 360) % 360, s, v]);
  };

  /* -------------------------------------------------------------- typing -- */

  const commitText = () => {
    setTyping(false);
    const hex = parseHex(text);
    if (!hex) return setText(shown.slice(1).toUpperCase());
    if (hex !== shown) {
      setHsv(toHsv(hex));
      onChange(hex);
    }
    done(hex);
  };

  const pickFromScreen = async () => {
    const Ctor = eyeDropper();
    if (!Ctor) return;
    try {
      const { sRGBHex } = await new Ctor().open();
      const hex = parseHex(sRGBHex);
      if (!hex) return;
      setHsv(toHsv(hex));
      onChange(hex);
      done(hex);
    } catch {
      /* dismissed with Esc */
    }
  };

  const choose = (hex: string) => {
    setHsv(toHsv(hex));
    onChange(hex);
    done(hex);
  };

  const [h, s, v] = hsv;
  const pure = fromHsv(h, 1, 1);

  return (
    // the axes run left to right in every language, like any slider here
    <div dir="ltr" className="flex w-58 flex-col gap-3 select-none">
      <div
        {...area}
        role="slider"
        tabIndex={0}
        aria-label={labels.area}
        aria-valuetext={`${Math.round(s * 100)}%, ${Math.round(v * 100)}%`}
        onKeyDown={onAreaKey}
        className="relative h-36 cursor-crosshair touch-none rounded-[14px] outline-none
                   shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]
                   focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
        style={{
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${pure})`,
        }}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute size-4.5 -translate-x-1/2 -translate-y-1/2 rounded-full
                     shadow-[0_0_0_2.5px_#fff,0_2px_8px_rgba(0,0,0,0.5)]"
          style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: shown }}
        />
      </div>

      <div
        {...strip}
        role="slider"
        tabIndex={0}
        aria-label={labels.hue}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(h)}
        onKeyDown={onStripKey}
        className="relative mx-2 h-3 cursor-pointer touch-none rounded-full outline-none
                   focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white/70"
        style={{
          background:
            "linear-gradient(to right, #f00 0%, #ff0 16.66%, #0f0 33.33%, #0ff 50%, #00f 66.66%, #f0f 83.33%, #f00 100%)",
        }}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 size-4.5 -translate-x-1/2 -translate-y-1/2 rounded-full
                     shadow-[0_0_0_2.5px_#fff,0_2px_8px_rgba(0,0,0,0.5)]"
          style={{ left: `${(h / 360) * 100}%`, background: pure }}
        />
      </div>

      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="size-8 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,0.15)]"
          style={{ background: shown }}
        />
        <label
          className="flex h-8 min-w-0 flex-1 items-center rounded-full bg-white/6 ps-3 pe-2 text-[12px]
                     shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] transition-[background-color,box-shadow]
                     focus-within:bg-white/9 focus-within:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.35)]"
        >
          <span className="text-ink-500">#</span>
          <input
            aria-label={labels.hex}
            value={text}
            maxLength={7}
            spellCheck={false}
            onFocus={(e) => {
              setTyping(true);
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const raw = e.target.value.replace(/[^0-9a-f]/gi, "").slice(0, 6).toUpperCase();
              setText(raw);
              // a whole colour shows at once; the store still waits for Enter or blur
              const hex = raw.length === 6 ? parseHex(raw) : null;
              if (hex) {
                setHsv(toHsv(hex));
                onChange(hex);
              }
            }}
            onBlur={commitText}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            className="ms-0.5 min-w-0 flex-1 bg-transparent font-mono tracking-[0.04em] text-ink-100 uppercase
                       outline-none"
          />
        </label>
        {eyeDropper() && (
          <button
            type="button"
            title={labels.eyedropper}
            aria-label={labels.eyedropper}
            onClick={() => void pickFromScreen()}
            className="grid size-8 shrink-0 place-items-center rounded-full bg-white/8 text-ink-200
                       transition-[background-color,transform] duration-200 hover:bg-white/14 hover:text-white
                       active:scale-90"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"
                 strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m2 22 1-1h3l9-9" />
              <path d="M3 21v-3l9-9" />
              <path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" />
            </svg>
          </button>
        )}
      </div>

      {recent.length > 0 && (
        <div>
          <div className="mb-1.5 px-0.5 text-[10.5px] font-medium text-ink-500">{labels.recent}</div>
          <div className="flex flex-wrap gap-1.5">
            {recent.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                title={c.toUpperCase()}
                onClick={() => choose(c)}
                className="size-5 rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,0.15)]
                           transition-transform duration-200 hover:scale-115 active:scale-90"
                style={{
                  background: c,
                  ...(c === shown ? { boxShadow: "0 0 0 2px #0b0b0c, 0 0 0 3.5px #fff" } : null),
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
