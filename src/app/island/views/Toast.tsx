import { Check, ScanText } from "lucide-react";
import type { Activity } from "../data/useActivities";
import { Art, Equalizer } from "./parts";
import { ActivityGlyph } from "./glyphs";

/** A live activity: what just happened, for a few seconds. */
export function Toast({ a, art, playing, tint, onAction }: {
  a: Activity;
  /** its button was pressed */
  onAction: () => void;
  art: string | null;
  playing: boolean;
  tint: string | null;
}) {
  const tone = a.tone ?? "var(--accent)";
  const song = a.icon === "track" || a.icon === "radio";
  return (
    <div className="flex h-full items-center gap-3 ps-3 pe-5">
      {song ? (
        <Art src={art} size={46} radius={14} />
      ) : (
        <div
          className="grid size-[46px] shrink-0 place-items-center rounded-full"
          style={{ background: `color-mix(in srgb, ${tone} 18%, transparent)`, color: tone }}
        >
          <ActivityGlyph icon={a.icon} size={21} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div dir="auto" className="truncate text-start text-[11px] font-semibold text-white/50">{a.subtitle}</div>
        <div dir="auto" className="truncate text-start text-[14px] font-bold tracking-tight text-white">{a.title}</div>
      </div>
      {song ? (
        <Equalizer playing={playing} colour={tint ?? undefined} height={18} />
      ) : a.action ? (
        <button
          type="button"
          className="island-ask-chip shrink-0"
          onClick={(e) => {
            // the rest of the pop-out opens the island
            e.stopPropagation();
            onAction();
          }}
        >
          <ScanText size={12} />
          {a.action.label}
        </button>
      ) : a.trailing ? (
        <span className="shrink-0 text-[17px] font-bold tabular-nums" style={{ color: tone }}>
          {a.trailing}
        </span>
      ) : (
        <Check size={18} style={{ color: tone }} className="shrink-0" />
      )}
    </div>
  );
}
