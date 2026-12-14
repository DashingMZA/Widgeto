import { Suspense, useEffect, useMemo } from "react";
import { Lock, LockOpen, Maximize2, X } from "lucide-react";
import type { DockZone } from "@/shared/types/geometry";
import type { WidgetInstance } from "@/shared/types/widget";
import type { ActionPayload, WidgetSettings } from "@/shared/desktop/protocol";
import { lookOf, tileAccent } from "@/shared/widgets/kinds";
import { paintsGround } from "@/shared/widgets/config";
import { cx } from "@/shared/lib/cx";
import { widgetBody } from "../bodies";
import { PrefsContext } from "../prefs";
import { ShellChip } from "./ShellChip";
import { useHoverIntent } from "./useHoverIntent";
import { useNativeGlass } from "./useNativeGlass";
import { useT } from "../i18n";
import { getLang, isRtl } from "@/shared/i18n/locale";

export function WidgetShell({
  widget,
  settings,
  onBattery,
  dragging,
  docking,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onAction,
}: {
  widget: WidgetInstance;
  settings: WidgetSettings;
  dragging: boolean;
  /** the zone the widget is currently being pulled into, if any */
  docking: DockZone | null;
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: () => void;
  onAction: (a: ActionPayload["action"]) => void;
  onBattery: boolean;
}) {
  const t = useT();
  const look = lookOf(widget.kind);
  const Body = widgetBody(widget.kind);
  const accent = tileAccent(widget.kind, widget.accent, settings.accent);
  // what is painted there is always made for white type
  const theme = paintsGround(widget.kind, widget.config) ? "dark" : (widget.theme ?? look.theme);
  const locked = widget.locked || settings.lockAll;
  const hover = useHoverIntent();
  const { reset } = hover;
  // a drag hides the controls; they come back only after the pointer settles
  useEffect(() => {
    if (dragging) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging]);

  const prefs = useMemo(
    () => ({
      clock24h: settings.clock24h,
      temperatureUnit: settings.temperatureUnit,
      powerSaver: settings.powerSaver,
      lowMemory: settings.lowMemory,
      reduceMotion: settings.reduceMotion,
      onBattery,
      config: widget.config ?? EMPTY_CONFIG,
    }),
    [
      settings.clock24h,
      settings.temperatureUnit,
      settings.powerSaver,
      settings.lowMemory,
      settings.reduceMotion,
      onBattery,
      widget.config,
    ],
  );

  const circle = look.shape === "circle";
  // Low-memory mode keeps tiles flat: no blur, as its setting promises.
  useNativeGlass(
    settings.widgetAlpha < 0.98 && settings.blur && !settings.lowMemory,
    settings.radius,
    circle,
  );

  return (
    <div
      className={cx(
        "tile group h-full w-full select-none",
        theme === "dark" ? "tile-dark" : "tile-light",
      )}
      style={{
        borderRadius: circle ? "50%" : settings.radius,
        cursor: locked ? "default" : dragging ? "grabbing" : "grab",
        // Everything the shell draws stays inside the tile. The OS window is
        // exactly the tile's size, so an outer shadow, an outer ring or a
        // scale-up is cut off square by the window's edge and shows as sharp
        // corners around the rounded tile. The carry and the magnet read as
        // rings drawn on the tile's own edge instead.
        transition: settings.reduceMotion ? "none" : "box-shadow 220ms cubic-bezier(0.22,1,0.36,1)",
        boxShadow: docking
          ? `inset 0 0 0 1.5px ${accent}`
          : dragging
            ? `inset 0 0 0 1px ${theme === "dark" ? "rgba(255,255,255,0.18)" : "rgba(10,10,11,0.14)"}`
            : "none",
        // @ts-expect-error custom property
        "--accent": accent,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      // double-click the card itself (not a control inside it) to step its size
      onDoubleClick={(e) => {
        if (!(e.target as HTMLElement).closest("[data-nodrag], button, input, textarea")) {
          onAction("cycle-size");
        }
      }}
      {...hover.handlers}
    >
      {/* window controls keep one order in every language, like the manager's
          title bar, and sit in the corner the content does not start from */}
      <div
        data-nodrag
        dir="ltr"
        className={cx(
          "absolute z-20 flex items-center gap-0.5 rounded-full p-0.5 transition-all duration-150",
          theme === "dark" ? "bg-white/12 text-white" : "bg-black/8 text-black",
          circle ? "top-2 left-1/2 -translate-x-1/2" : isRtl(getLang()) ? "top-2 left-2" : "top-2 right-2",
          // only once the pointer has settled on the tile: appearing on
          // arrival put them over the widget's own controls mid-reach
          !dragging && hover.shown ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
        )}
        style={{ backdropFilter: settings.lowMemory ? undefined : "blur(8px)" }}
      >
        <ShellChip title={t("Resize")} onClick={() => onAction("cycle-size")}>
          <Maximize2 size={11} />
        </ShellChip>
        <ShellChip title={locked ? t("Unlock") : t("Lock")} onClick={() => onAction("lock")}>
          {locked ? <Lock size={11} /> : <LockOpen size={11} />}
        </ShellChip>
        <ShellChip title={t("Remove")} onClick={() => onAction("hide")}>
          <X size={12} />
        </ShellChip>
      </div>

      <Suspense fallback={null}>
        <PrefsContext.Provider value={prefs}>
          <Body kind={widget.kind} size={widget.size} />
        </PrefsContext.Provider>
      </Suspense>
    </div>
  );
}

/** Hoisted so an unconfigured widget does not hand its body a new object each render. */
const EMPTY_CONFIG: Record<string, unknown> = {};
