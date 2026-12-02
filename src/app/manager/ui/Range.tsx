import { Slider } from "@base-ui/react/slider";
import { digits } from "@/shared/i18n/format";

export function Range({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  format,
  disabled,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  format?: (v: number) => string;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <Slider.Root
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
        // sliders keep low-to-high left to right in every language
        dir="ltr"
        className="w-full data-disabled:opacity-35"
      >
        <Slider.Control className="flex h-5 w-full items-center">
          <Slider.Track className="h-1 w-full rounded-full bg-white/12">
            <Slider.Indicator className="h-full rounded-full bg-accent" />
            <Slider.Thumb
              aria-label={label}
              className="size-3.25 rounded-full bg-ink-100 shadow-[0_0_0_3px_var(--color-ink-850)]
                         hover:bg-white has-focus-visible:outline-2
                         has-focus-visible:outline-offset-3 has-focus-visible:outline-accent-text"
            />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
      <span className="min-w-10 shrink-0 text-end text-[11.5px] whitespace-nowrap text-ink-400 tabular-nums">
        {digits(format ? format(value) : value)}
      </span>
    </div>
  );
}
