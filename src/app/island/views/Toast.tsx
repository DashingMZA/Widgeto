import { Check, FolderOpen, Mic, Palette, Pencil, Play, ScanText } from "lucide-react";
import type { Activity, ActivityAction } from "../data/useActivities";
import { Art, Equalizer } from "./parts";
import { ActivityGlyph } from "./glyphs";

const ACTION_ICON: Record<ActivityAction["icon"], typeof Check> = {
  text: ScanText,
  edit: Pencil,
  folder: FolderOpen,
  open: Play,
  palette: Palette,
  mic: Mic,
};

/** A live activity: what just happened, for a few seconds. */
export function Toast({ a, art, playing, tint, onAction }: {
  a: Activity;
  /** one of its buttons was pressed */
  onAction: (run: () => void) => void;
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
      ) : a.icon === "shot" && a.art ? (
        <img
          src={a.art}
          alt=""
          draggable={false}
          className="size-[46px] shrink-0 rounded-[14px] object-cover shadow-[0_0_0_1px_rgba(255,255,255,.12)]"
        />
      ) : a.swatch ? (
        <div
          className="size-[46px] shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,.2)]"
          style={{ background: a.swatch }}
        />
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
      ) : a.actions ? (
        <span className="flex shrink-0 items-center gap-1">
          {a.actions.map((x, i) => {
            const I = ACTION_ICON[x.icon];
            return (
              <button
                key={x.icon}
                type="button"
                title={x.label}
                aria-label={x.label}
                className={i === 0 ? "island-ask-chip" : "island-icon-btn island-icon-sm"}
                onClick={(e) => {
                  // the rest of the pop-out opens the island
                  e.stopPropagation();
                  onAction(x.run);
                }}
              >
                <I size={i === 0 ? 12 : 14} />
                {i === 0 && x.label}
              </button>
            );
          })}
        </span>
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
