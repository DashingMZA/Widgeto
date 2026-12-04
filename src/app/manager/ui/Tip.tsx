import type { ReactNode } from "react";
import { Tooltip } from "@base-ui/react/tooltip";

export function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={<span className="inline-flex" />}>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6} className="z-950">
          <Tooltip.Popup
            className="popup menu rounded-full px-2.5 py-1 text-[11.5px] font-medium text-ink-100"
          >
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
