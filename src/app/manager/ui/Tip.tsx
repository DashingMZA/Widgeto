import type { ReactNode } from "react";
import { Tooltip } from "@base-ui/react/tooltip";

export function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={<span className="inline-flex" />}>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6} className="z-950">
          <Tooltip.Popup
            className="popup rounded-md border border-white/10 bg-ink-800 px-2 py-1 text-[11.5px]
                       text-ink-200 shadow-[0_10px_24px_-8px_rgba(0,0,0,0.8)]"
          >
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
