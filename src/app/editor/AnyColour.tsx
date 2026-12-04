import { useEffect, useRef, useState } from "react";
import { ColourPanel } from "@/shared/colour/ColourPanel";
import { useT } from "./i18n";

/**
 * The rainbow swatch at the end of the editor's colours: it opens the app's
 * own picker under it. A popover written by hand — this window stays clear of
 * the component library.
 */
export function AnyColour({
  value,
  custom,
  onChange,
}: {
  value: string;
  /** the colour in use is not one of the fixed swatches */
  custom: boolean;
  onChange: (hex: string) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Esc closes the picker, not the whole editor
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open]);

  return (
    <div ref={box} className="relative grid">
      <button
        type="button"
        role="radio"
        aria-checked={custom}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={t("Another colour")}
        aria-label={t("Another colour")}
        className="editor-swatch editor-any grid place-items-center"
        onClick={() => setOpen((v) => !v)}
      >
        {custom && <span className="size-2 rounded-full ring-2 ring-black/60" style={{ background: value }} />}
      </button>
      {open && (
        <div role="dialog" aria-label={t("Another colour")} className="editor-pop">
          <ColourPanel
            value={value}
            onChange={onChange}
            labels={{
              area: t("Saturation and brightness"),
              hue: t("Hue"),
              hex: t("Hex code"),
              eyedropper: t("Pick a colour from the screen"),
              recent: t("Recent"),
            }}
          />
        </div>
      )}
    </div>
  );
}
