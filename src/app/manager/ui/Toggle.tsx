import { Switch } from "@base-ui/react/switch";
import { cn } from "./cn";

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  /** read out when the switch has no visible label of its own */
  label?: string;
}) {
  return (
    <Switch.Root
      checked={checked}
      onCheckedChange={onChange}
      aria-label={label}
      className={cn(
        "relative flex h-5 w-8.5 shrink-0 items-center rounded-full bg-white/14 transition-colors duration-150",
        "hover:bg-white/20 data-checked:bg-accent data-checked:hover:brightness-110",
      )}
    >
      <Switch.Thumb
        className={cn(
          "block size-3.5 rounded-full bg-ink-300 transition-transform duration-200 ease-out-expo",
          "translate-x-0.75 data-checked:translate-x-4.25 data-checked:bg-on-accent",
          // the switch is mirrored in right-to-left, so the thumb travels the other way
          "rtl:-translate-x-0.75 rtl:data-checked:-translate-x-4.25",
        )}
      />
    </Switch.Root>
  );
}
