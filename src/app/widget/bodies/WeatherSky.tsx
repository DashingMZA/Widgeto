import type { Weather } from "@/shared/ipc/commands";
import type { SizeKey } from "@/shared/types/widget";
import { getLang, isRtl } from "@/shared/i18n/locale";
import { skyLabel } from "@/shared/i18n/weather";
import { SkyScene, sceneFor } from "@/shared/weather/SkyScene";
import { SkyGlyph } from "@/shared/weather/SkyGlyph";
import { isNight, type Sky } from "@/shared/weather/sky";
import { bySize } from "../lib/scale";
import { useT } from "../i18n";

/** The Weather widget as a picture: the sky there now, and the temperature large over it. */
export function WeatherSky({ wx, sky, size, temp, note }: {
  wx: Weather;
  sky: Sky;
  size: SizeKey;
  /** a temperature in the chosen unit and digits, without its degree sign */
  temp: (c: number) => string;
  /** said under the condition: sample data, or how old the reading is */
  note?: string | null;
}) {
  const t = useT();
  const today = wx.forecast[0];
  const now = temp(wx.tempC);
  // three places ("104", "-12") have to share the row with the high and low
  const long = now.length > 2;
  const big = bySize(size, 71, 90, 114) * (long ? 0.69 : 1);
  const side = bySize(size, 15.5, 19, 24) * (long ? 0.88 : 1);

  return (
    <div className="relative h-full w-full text-white" title={wx.place}>
      <SkyScene scene={sceneFor(wx)} sky={sky} opacity="var(--widget-alpha)" mirrored={isRtl(getLang())} />
      <div className="relative flex h-full flex-col justify-between" style={{ padding: bySize(size, 17, 21, 26) }}>
        <div className="min-w-0" style={{ textShadow: "0 1px 5px rgb(8 20 50 / 0.28)" }}>
          <div className="flex items-center" style={{ gap: bySize(size, 7, 8, 10) }}>
            <SkyGlyph icon={wx.icon} night={isNight(sky)} size={bySize(size, 21, 25, 31)} />
            <span className="min-w-0 truncate px-0.5 font-medium tracking-[-0.015em]" style={{ fontSize: bySize(size, 16, 19, 24) }}>
              {skyLabel(wx.condition, isNight(sky))}
            </span>
          </div>
          {size === "lg" && (
            <div className="mt-1.5 truncate text-[13px] font-medium text-white/80">
              <bdi>{wx.place}</bdi> · {t("feels")} {temp(wx.feelsC)}&deg;
            </div>
          )}
          {note && <div className="mt-1 truncate text-[10px] font-medium text-white/80">{note}</div>}
        </div>

        <div className="flex items-end justify-between" style={{ textShadow: "0 1px 8px rgb(8 20 50 / 0.3)" }}>
          <span dir="ltr" className="sky-numeral relative flex items-start" style={{ fontSize: big }}>
            {now}
            <i className="sky-degree" />
          </span>
          {today && (
            <span className="sky-side text-end tabular-nums" style={{ fontSize: side }}>
              <span className="block"><span className="opacity-65">{t("H:")}</span>{temp(today.hiC)}&deg;</span>
              <span className="block"><span className="opacity-65">{t("L:")}</span>{temp(today.loC)}&deg;</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
