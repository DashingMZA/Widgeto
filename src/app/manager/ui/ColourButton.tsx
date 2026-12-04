import { Popover } from "@base-ui/react/popover";
import { ColourPanel } from "@/shared/colour/ColourPanel";
import { useFrameCommit } from "@/app/manager/lib/frameCommit";
import { useT } from "@/app/manager/i18n";
import { cn } from "./cn";

const RAINBOW = "conic-gradient(#ff4dd8,#ff5b2e,#ffb020,#3ddc84,#4aa8ff,#7c6cff,#ff4dd8)";

/**
 * The last swatch in a row: a rainbow that opens the app's own colour picker.
 * When the colour in use is not one of the swatches beside it, the button
 * wears that colour inside its rainbow ring, so the choice stays visible.
 *
 * Every pixel of a drag is a colour, so the write behind it is held to one a frame.
 */
export function ColourButton({
  value,
  onChange,
  custom,
}: {
  value: string;
  onChange: (hex: string) => void;
  /** the colour in use is one the swatches do not have */
  custom: boolean;
}) {
  const t = useT();
  const commit = useFrameCommit<string>(onChange);

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label={t("Custom colour")}
        title={t("Custom colour")}
        className={cn(
          "relative grid size-4.5 place-items-center rounded-full transition-[box-shadow,transform] duration-200",
          "ease-spring hover:scale-110 data-popup-open:scale-110",
          custom && "shadow-[0_0_0_2px_var(--color-ink-850),0_0_0_3.5px_var(--color-ink-100)]",
        )}
        style={{ background: RAINBOW }}
      >
        {custom && <span className="size-2.5 rounded-full ring-2 ring-ink-850" style={{ background: value }} />}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={10} align="end" collisionPadding={10} className="z-900 outline-none">
          <Popover.Popup className="popup menu p-3">
            <ColourPanel
              value={value}
              onChange={commit}
              labels={{
                area: t("Saturation and brightness"),
                hue: t("Hue"),
                hex: t("Hex code"),
                eyedropper: t("Pick a colour from the screen"),
                recent: t("Recent"),
              }}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
