import { useEffect, useState } from "react";
import { Reveal, SectionHead } from "../components/Reveal";
import { Widget, WIDGETS, type WidgetInfo } from "../widgets";
import { useT } from "../lib/i18n";

function useTileSize() {
  const pick = () => (window.innerWidth >= 1024 ? 168 : window.innerWidth >= 640 ? 140 : 116);
  const [size, setSize] = useState(pick);
  useEffect(() => {
    const on = () => setSize(pick());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return size;
}

const SOURCES: { id: WidgetInfo["source"]; dot: string }[] = [
  { id: "machine", dot: "#ff4dd8" },
  { id: "live", dot: "#60a5fa" },
  { id: "local", dot: "#3ddc84" },
];

/** One endless row of tiles, drifting sideways; it holds still while the pointer is on it. */
function Row({ items, size, reverse, seconds }: { items: WidgetInfo[]; size: number; reverse?: boolean; seconds: number }) {
  const { t } = useT();
  // one pass has to be wider than the widest screen, or the seam shows; then two passes make the loop
  const reps = Math.max(1, Math.ceil(2000 / (items.length * (size + 24))));
  const pass = Array.from({ length: reps }, () => items).flat();
  const loop = [...pass, ...pass];
  return (
    <div className="wall-row flex w-max" style={{ animation: `${reverse ? "drift-right" : "drift-left"} ${seconds * reps}s linear infinite` }}>
      {loop.map((w, i) => (
        <figure key={i} className="flex flex-col items-center pr-4 sm:pr-6" aria-hidden={i >= items.length || undefined}>
          <div className="rounded-[32px] shadow-[0_24px_40px_-22px_rgba(0,0,0,0.45)]">
            <Widget kind={w.kind} size={size} />
          </div>
          <figcaption className="mt-3 text-[12.5px] font-medium text-mute">{t.widgets.names?.[w.kind] ?? w.name}</figcaption>
        </figure>
      ))}
    </div>
  );
}

export function WidgetsSection() {
  const size = useTileSize();
  const { t, num } = useT();
  const half = Math.ceil(WIDGETS.length / 2);
  return (
    <section id="widgets" className="relative py-20 sm:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead n="01" label={t.widgets.label} title={<>{t.widgets.a} <span className="serif">{t.widgets.b}</span></>}>
          {t.widgets.text}
        </SectionHead>
      </div>

      <Reveal delay={0.05} dir="ltr" className="wall mt-14 space-y-6 overflow-hidden py-2 [mask-image:linear-gradient(90deg,transparent,black_8%,black_92%,transparent)] sm:space-y-8">
        <Row items={WIDGETS.slice(0, half)} size={size} seconds={60} />
        <Row items={WIDGETS.slice(half)} size={size} seconds={54} reverse />
      </Reveal>

      <div className="mx-auto mt-10 flex max-w-6xl flex-wrap justify-center gap-x-6 gap-y-2 px-5 text-[13.5px] text-mute">
        {SOURCES.map((s) => (
          <span key={s.id} className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: s.dot }} />
            <b className="font-semibold text-coal">{num(WIDGETS.filter((w) => w.source === s.id).length)}</b> {t.widgets.sources[s.id]}
          </span>
        ))}
      </div>
    </section>
  );
}
