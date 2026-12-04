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
        className="group w-full data-disabled:opacity-35"
      >
        <Slider.Control className="flex h-5 w-full items-center">
          {/* the island's slider: a thin line that thickens under the pointer */}
          <Slider.Track
            className="h-1 w-full rounded-full bg-white/14 transition-[height] duration-200 ease-spring
                       group-hover:h-1.75 group-data-dragging:h-1.75"
          >
            <Slider.Indicator className="h-full rounded-full bg-accent" />
            <Slider.Thumb
              aria-label={label}
              className="size-3.5 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.5)]
                         transition-transform duration-200 ease-spring hover:scale-115
                         has-focus-visible:outline-2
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
