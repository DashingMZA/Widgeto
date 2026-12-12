import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "./cn";

export function Picker<T extends string>({
  value,
  onChange,
  options,
  label,
  narrow,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  /** read out when nothing beside it names it */
  label?: string;
  /** for a short list of numbers */
  narrow?: boolean;
}) {
  return (
    // `items` lets the trigger show the chosen option's label, not its raw value
    <Select.Root items={options} value={value} onValueChange={(v) => onChange(v as T)}>
      <Select.Trigger
        aria-label={label}
        className={cn(
          "flex h-8 max-w-52 items-center justify-between gap-2 rounded-full bg-white/6",
          "ps-3 pe-2.5 text-[12px] text-ink-100 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]",
          "transition-[background-color,box-shadow] hover:bg-white/9",
          "data-popup-open:shadow-[inset_0_0_0_1px_var(--accent-fill)]",
          narrow ? "min-w-16" : "min-w-30",
        )}
      >
        <Select.Value className="truncate" />
        <Select.Icon>
          <ChevronDown size={13} className="text-ink-500" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={6} className="z-900 outline-none">
          <Select.Popup
            className="popup menu max-h-[min(264px,var(--available-height))] min-w-(--anchor-width) overflow-y-auto"
          >
            {options.map((o) => (
              <Select.Item
                key={o.value}
                value={o.value}
                className="menu-item justify-between gap-4"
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
