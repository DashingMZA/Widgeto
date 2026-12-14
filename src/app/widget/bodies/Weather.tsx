import {
  Cloud, CloudFog, CloudMoon, CloudOff, CloudRain, CloudSun, MapPinOff, Moon, RotateCw, Snowflake, Sun, WifiOff, Zap,
} from "lucide-react";
import { Muted, Pad, Say } from "../ui";
import { useWidgetConfig, useWidgetPrefs } from "../prefs";
import { useWeather } from "../data/useRemote";
import { bySize } from "../lib/scale";
import { useNow } from "../lib/hooks";
import { isNight, skyAt } from "@/shared/weather/sky";
import { since, type WeatherProblem } from "@/shared/weather/problem";
import type { SizeKey } from "@/shared/types/widget";
import type { WidgetBodyProps } from "./props";
import { conditionShort } from "@/shared/i18n/weather";
import { digits, useT } from "../i18n";
import { WeatherSky } from "./WeatherSky";
import { SkyScene } from "@/shared/weather/SkyScene";

const ICONS = {
  sun: Sun,
  part: CloudSun,
  cloud: Cloud,
  fog: CloudFog,
  rain: CloudRain,
  snow: Snowflake,
  storm: Zap,
};
/** After dark the sun gives way to the moon. */
const NIGHT_ICONS: Partial<typeof ICONS> = { sun: Moon, part: CloudMoon };

export default function WeatherWidget({ size }: WidgetBodyProps) {
  const { temperatureUnit: unit } = useWidgetPrefs();
  const cfg = useWidgetConfig("weather");
  const { data: wx, live, loading, problem, online, behind, retrying, refetch } = useWeather(cfg.place, cfg.lat, cfg.lon, cfg.refreshSec);
  const now = useNow(60_000);

  const tr = useT();
  const t = (c: number) => digits(unit === "C" ? c : Math.round((c * 9) / 5 + 32));
  const sky = skyAt(wx, now.getTime());
  const night = isNight(sky);
  const key = wx.icon as keyof typeof ICONS;
  const Icon = (night && NIGHT_ICONS[key]) || ICONS[key] || CloudSun;
  const today = wx.forecast[0];

  const big = bySize(size, 20, 25, 31);
  const small = bySize(size, 14, 17, 21);

  // never the sample city dressed up as yours
  if (problem || loading) {
    const shown = problem ? (
      <Notice size={size} problem={problem} retrying={retrying} onRetry={() => void refetch()} />
    ) : (
      <Loading size={size} />
    );
    if (cfg.style !== "sky") return shown;
    return (
      <div className="relative h-full w-full">
        <SkyScene scene="overcast" sky="night" opacity="var(--widget-alpha)" />
        <div className="relative h-full">{shown}</div>
      </div>
    );
  }

  const ago = behind == null ? null : since(behind, now.getTime());
  const age = ago && (ago.unit === "min" ? tr("{n} min ago", { n: ago.n }) : tr("{n} h ago", { n: ago.n }));

  const stale = age && (online ? tr("Updated {ago}", { ago: age }) : tr("Offline · {ago}", { ago: age }));

  if (cfg.style === "sky") {
    return <WeatherSky wx={wx} sky={sky} size={size} temp={t} note={live ? stale : tr("sample data")} />;
  }

  return (
    <Pad size={size} className="justify-center gap-1">
      <Say>
        <span style={{ fontSize: big }}>
          {t(wx.tempC)}&deg;{unit}
        </span>{" "}
        <span style={{ fontSize: small }}>
          <Muted>{tr("now")}</Muted>
        </span>
      </Say>
      <Say>
        <span style={{ fontSize: small }}>
          <Muted>{tr("in")}</Muted>
        </span>{" "}
        <span style={{ fontSize: big }}>{wx.place}</span>
      </Say>
      <Say>
        <span style={{ fontSize: small }}>
          <Muted>{tr("feels")}</Muted>
        </span>{" "}
        <span style={{ fontSize: big }}>{t(wx.feelsC)}&deg;</span>
      </Say>

      <div className="mt-1.5 flex items-center gap-1.5">
        <Icon size={bySize(size, 16, 20)} strokeWidth={2} className="shrink-0" />
        <Say style={{ fontSize: big }}>{conditionShort(wx.condition)}</Say>
      </div>

      {size === "lg" && today && (
        <Say style={{ fontSize: small }}>
          <Muted>{tr("high")}</Muted> {t(today.hiC)}&deg; <Muted>{tr("low")}</Muted> {t(today.loC)}&deg;
        </Say>
      )}

      {!live ? (
        <div className="dimmer mt-1 text-[9.5px] font-semibold">{tr("sample data")}</div>
      ) : stale ? (
        <div className="dimmer mt-1 flex items-center gap-1 text-[9.5px] font-semibold">
          {!online && <WifiOff size={10} className="shrink-0" />}
          {stale}
        </div>
      ) : null}
    </Pad>
  );
}

/** The tile with no weather to show: what is wrong, and what to do about it. */
function Notice({ size, problem, retrying, onRetry }: {
  size: SizeKey;
  problem: WeatherProblem;
  retrying: boolean;
  onRetry: () => void;
}) {
  const tr = useT();
  const Glyph = problem === "offline" ? WifiOff : problem === "place" ? MapPinOff : CloudOff;
  const title =
    problem === "offline" ? tr("You’re offline") : problem === "place" ? tr("City not found") : tr("Weather unavailable");
  const body =
    problem === "offline"
      ? tr("Weather returns when you’re back online.")
      : problem === "place"
        ? tr("Check the spelling or pick another city.")
        : tr("Check your internet, VPN or proxy.");
  // asking again cannot find a city that is not there
  const canRetry = problem !== "place";

  return (
    <Pad size={size} className="items-start justify-center">
      <span
        className="grid shrink-0 place-items-center rounded-full"
        style={{
          width: bySize(size, 30, 36, 44),
          height: bySize(size, 30, 36, 44),
          color: "var(--accent)",
          background: "color-mix(in srgb, var(--accent) 18%, transparent)",
        }}
      >
        <Glyph size={bySize(size, 16, 18, 22)} strokeWidth={2.2} />
      </span>
      <div role="status" className="contents">
        <div className="display mt-2.5" style={{ fontSize: bySize(size, 15, 18, 22) }}>
          {title}
        </div>
        {/* the small tile has room for the message or the button, not both */}
        {(size !== "sm" || !canRetry) && (
          <div className="dim mt-1 leading-snug font-medium" style={{ fontSize: bySize(size, 11, 11.5, 13) }}>
            {body}
          </div>
        )}
      </div>
      {canRetry && (
        <button
          type="button"
          data-nodrag
          disabled={retrying}
          onClick={onRetry}
          className="mt-3 flex shrink-0 items-center gap-1.5 rounded-full bg-current/10 px-3 py-1.5 text-[11px] font-bold transition-[background-color,scale] duration-150 hover:bg-current/18 active:scale-95 disabled:opacity-60"
        >
          <RotateCw size={11} strokeWidth={2.6} className={retrying ? "animate-spin" : undefined} />
          {retrying ? tr("Trying…") : tr("Try again")}
        </button>
      )}
    </Pad>
  );
}

/** The shape of the reading, while the first one is on its way. */
function Loading({ size }: { size: SizeKey }) {
  const tr = useT();
  const bar = (width: string, height: number) => (
    <span className="block shrink-0 rounded-full bg-current/10" style={{ width, height }} />
  );
  return (
    <Pad size={size} className="justify-center">
      <div role="status" aria-label={tr("Loading weather")} className="flex animate-pulse flex-col gap-2.5 motion-reduce:animate-none">
        {bar("48%", bySize(size, 18, 22, 27))}
        {bar("76%", bySize(size, 18, 22, 27))}
        {bar("58%", bySize(size, 18, 22, 27))}
        {bar("40%", bySize(size, 12, 14, 17))}
      </div>
    </Pad>
  );
}
