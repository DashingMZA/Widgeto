import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Lyrics } from "@/shared/ipc/commands";
import { cx } from "@/shared/lib/cx";
import { lineDir } from "./useLyrics";

/** After browsing with the wheel, how long until it goes back to the song. */
const BROWSE_MS = 2500;
/** Lines further than this from the current one are out of sight: not animated. */
const NEAR = 5;
/** Each line below the current one sets off this much after the one above it. */
const STAGGER_MS = 34;

/**
 * Lyrics that follow the song: the current line lit, the rest receding from
 * it, all of them moving up together in a short cascade when it changes.
 * Untimed lyrics are a plain scroll of the same lines.
 *
 * The lines never leave the flow; they are all shifted by the same amount,
 * measured from wherever the current one is, so wrapped lines just work.
 */
export function LyricsView({ lyrics, index, tint, size, anchor = 0.42, solo, flat, calm, paused, onSeek, browse, className }: {
  lyrics: Lyrics;
  /** the current line, -1 before the first */
  index: number;
  /** the glow behind the current line */
  tint: string;
  /** text size of the current line, in px */
  size: number;
  /** where the current line sits, as a share of the height */
  anchor?: number;
  /** only the current line, for a space with room for no more */
  solo?: boolean;
  /** no blur */
  flat?: boolean;
  /** reduced motion */
  calm?: boolean;
  paused?: boolean;
  /** click a line to jump to it */
  onSeek?: (sec: number) => void;
  /** the wheel looks through the lines */
  browse?: boolean;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState<number | null>(null);
  const [offset, setOffset] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { lines, synced } = lyrics;
  const at = Math.max(0, index);

  // where the stack has to be for the current line to sit on the anchor
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const place = () => {
      const line = el.children[at] as HTMLElement | undefined;
      if (!line) return;
      setShift(synced ? el.clientHeight * anchor - (line.offsetTop + line.offsetHeight / 2) : 0);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [lines, at, synced, anchor, size]);

  // the first placement is where it starts, not somewhere to travel from
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => setOffset(0), [lines]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onWheel = (e: React.WheelEvent) => {
    const el = box.current;
    if (!browse || !el || shift === null) return;
    // the island's own wheel is the volume
    e.stopPropagation();
    const top = synced ? el.clientHeight * anchor : 0;
    const last = el.lastElementChild as HTMLElement | null;
    const height = last ? last.offsetTop + last.offsetHeight : 0;
    const bottom = synced ? el.clientHeight * anchor - height : Math.min(0, el.clientHeight - height);
    setOffset((o) => Math.min(top, Math.max(bottom, shift + o - e.deltaY * 0.6)) - shift);
    if (!synced) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOffset(0), BROWSE_MS);
  };

  const browsing = offset !== 0 || !synced;
  const Line = onSeek && synced ? "button" : "div";

  return (
    <div
      ref={box}
      className={cx("lyrics", className)}
      data-ready={ready || undefined}
      data-browsing={browsing || undefined}
      data-solo={solo || undefined}
      data-flat={flat || undefined}
      data-calm={calm || undefined}
      data-paused={paused || undefined}
      style={{ fontSize: size, "--lyric-tint": tint } as CSSProperties}
      onWheel={onWheel}
    >
      {lines.map((l, i) => {
        const d = i - at;
        const far = Math.abs(d) > NEAR;
        const on = synced && i === index;
        return (
          <Line
            key={i}
            tabIndex={Line === "button" ? -1 : undefined}
            dir={lineDir(l.text)}
            className={cx("lyric", on && "is-on", far && "is-far")}
            data-d={Math.min(3, Math.abs(d))}
            style={{
              transform: `translateY(${(shift ?? 0) + offset}px) scale(${on || browsing ? 1 : 0.94})`,
              transitionDelay: !calm && !browsing && d > 0 && !far ? `${d * STAGGER_MS}ms` : undefined,
            }}
            onClick={onSeek && l.t !== null ? () => onSeek(l.t as number) : undefined}
          >
            {l.text ? l.text : synced ? <Dots /> : " "}
          </Line>
        );
      })}
    </div>
  );
}

/** Nothing is being sung: three dots, breathing. */
function Dots() {
  return (
    <span className="lyric-dots" aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}
