import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";

export function Picker<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    // `items` lets the trigger show the chosen option's label, not its raw value
    <Select.Root items={options} value={value} onValueChange={(v) => onChange(v as T)}>
      <Select.Trigger
        className="flex h-7.5 max-w-52 min-w-30 items-center justify-between gap-2 rounded-md border
                   border-white/10 bg-black/22 px-2.5 text-[12px] text-ink-100 transition-colors
                   hover:border-white/18 data-popup-open:border-accent"
      >
        <Select.Value className="truncate" />
        <Select.Icon>
          <ChevronDown size={13} className="text-ink-500" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={6} className="z-900 outline-none">
          <Select.Popup
            className="popup min-w-(--anchor-width) overflow-hidden rounded-lg border border-white/10
                       bg-ink-800 p-1 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.8)]"
          >
            {options.map((o) => (
              <Select.Item
                key={o.value}
                value={o.value}
                className="flex cursor-default items-center justify-between gap-4 rounded-[5px] px-2 py-1.5
                           text-[12px] text-ink-200 outline-none select-none
                           data-highlighted:bg-(--accent-soft) data-highlighted:text-white"
              >
                <Select.ItemText>{o.label}</Select.ItemText>
                <Select.ItemIndicator>
                  <Check size={13} className="text-accent-text" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
