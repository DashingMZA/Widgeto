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
        "relative flex h-5.5 w-9.5 shrink-0 items-center rounded-full bg-white/14 transition-colors duration-200",
        "hover:bg-white/20 data-checked:bg-accent data-checked:hover:brightness-110",
      )}
    >
      <Switch.Thumb
        className={cn(
          // white, like everything on the island you can press, and it springs across
          "block size-4 rounded-full bg-white/75 shadow-[0_1px_3px_rgba(0,0,0,0.4)]",
          "transition-[translate,background-color] duration-300 ease-spring",
          "translate-x-0.75 data-checked:translate-x-4.75 data-checked:bg-white",
          // the switch is mirrored in right-to-left, so the thumb travels the other way
          "rtl:-translate-x-0.75 rtl:data-checked:-translate-x-4.75",
        )}
      />
    </Switch.Root>
  );
}
