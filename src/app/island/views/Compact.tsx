import { useLayoutEffect, useRef, useState } from "react";
import { BatteryLow, BatteryMedium, MicOff, Pause, Zap } from "lucide-react";
import type { BatteryStats, Volume, Weather } from "@/shared/ipc/commands";
import type { IslandIdle } from "@/shared/types/settings";
import { clock, mmss } from "../lib/format";
import type { Track } from "../data/useMedia";
import type { SungLine } from "../data/useLyrics";
import type { Focus } from "../data/useFocus";
import { Art, Equalizer, Ring } from "./parts";
import { CAMERA_TONE, MIC_TONE, VolumeGlyph, WeatherGlyph } from "./glyphs";
import type { RadioRemote } from "../data/useIslandRadio";
import { StationIcon } from "@/shared/radio/StationIcon";
import { fmtDate } from "@/shared/i18n/format";
import type { Recording } from "../data/useRecording";
import { digits, useT } from "../i18n";

/*
 * The resting pill keeps one physical layout in every language: it shares the
 * pill with the privacy dots on its right and with the detached timer bubble,
 * so only its words and digits change, never the order of what is in it.
 */

/**
 * Nothing going on: the time, and one quiet fact on the right — the one the
 * user picked, or on "auto" whichever matters most right now.
 */
export function IdleCompact({ now, h24, show, battery, weather, temp }: {
  now: Date;
  h24: boolean;
  show: IslandIdle;
  battery: BatteryStats | undefined;
  weather: Weather | undefined;
  temp: (c: number) => string;
}) {
  const pct = battery?.present ? Math.round(battery.percent) : null;
  const auto = show === "auto";
  let right: React.ReactNode;
  if (show === "none") {
    right = null;
  } else if (show === "battery" && pct !== null && !battery?.charging && pct > 20) {
    right = (
      <span className="flex items-center gap-1 text-[12px] font-semibold tabular-nums text-white/80">
        <BatteryMedium size={14} />
        {digits(`${pct}%`)}
      </span>
    );
  } else if ((auto || show === "battery") && battery?.present && battery.charging) {
    right = (
      <span className="flex items-center gap-1 text-[12px] font-semibold tabular-nums text-[#4ade80]">
        <Zap size={12} className="fill-current" />
        {digits(`${pct ?? 0}%`)}
      </span>
    );
  } else if ((auto || show === "battery") && pct !== null && pct <= 20) {
    right = (
      <span className="flex items-center gap-1 text-[12px] font-semibold tabular-nums text-[#f87171]">
        <BatteryLow size={14} />
        {digits(`${pct}%`)}
      </span>
    );
  } else if ((auto || show === "weather") && weather) {
    right = (
      <span className="flex items-center gap-1 text-[12px] font-semibold tabular-nums text-white/80">
        <WeatherGlyph icon={weather.icon} size={13} />
        {temp(weather.tempC)}
      </span>
    );
  } else {
    right = (
      <span className="text-[11.5px] font-semibold text-white/55">
        {fmtDate(now, { weekday: "short", day: "numeric" })}
      </span>
    );
  }

  return (
    <div dir="ltr" className={`flex h-full items-center px-4 ${right ? "justify-between" : "justify-center"}`}>
      <span className="text-[13px] font-semibold tabular-nums tracking-tight text-white">{clock(now, h24)}</span>
      {right}
    </div>
  );
}

/** Music is playing: the cover on the left, the bars on the right. */
export function MediaCompact({ track }: { track: Track }) {
  return (
    <div dir="ltr" className="flex h-full items-center justify-between pl-1.5 pr-3.5">
      <Art src={track.art} size={24} radius={8} className={track.media?.playing ? "" : "opacity-60"} />
      <Equalizer playing={!!track.media?.playing} colour={track.tint ?? undefined} />
    </div>
  );
}

/** The line being sung, between the cover and the bars. */
export function LyricCompact({ track, line }: { track: Track; line: SungLine }) {
  return (
    <div dir="ltr" className="flex h-full items-center gap-2.5 pl-1.5 pr-3.5">
      <Art src={track.art} size={24} radius={8} />
      <LyricTicker line={line} />
      <Equalizer playing={!!track.media?.playing} colour={track.tint ?? undefined} />
    </div>
  );
}

/** One line at a time: the new one rises into focus as the old one leaves upward. */
function LyricTicker({ line }: { line: SungLine }) {
  const [old, setOld] = useState<SungLine | null>(null);
  const prev = useRef(line);
  useLayoutEffect(() => {
    if (prev.current.key === line.key) return;
    setOld(prev.current);
    prev.current = line;
    const t = setTimeout(() => setOld(null), 260);
    return () => clearTimeout(t);
    // the line is a fresh object every render; its key says when it changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line.key]);

  return (
    <div className="island-ticker">
      {old && old.key !== line.key && (
        <div key={old.key} className="island-ticker-line is-leaving" aria-hidden>
          <Glide line={old} />
        </div>
      )}
      <div key={line.key} className="island-ticker-line is-entering">
        <Glide line={line} />
      </div>
    </div>
  );
}

/** A line too long for the pill slides along while it is sung, so its end is seen too. */
function Glide({ line }: { line: SungLine }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el?.parentElement) setOver(Math.max(0, el.offsetWidth - el.parentElement.clientWidth));
  }, [line.text]);
  return (
    <span
      ref={ref}
      dir={line.dir}
      className={over > 0 ? "island-glide is-over" : "island-glide"}
      style={{
        ["--over" as string]: `${line.dir === "rtl" ? over : -over}px`,
        // linger on the start and on the end
        animationDuration: `${line.seconds * 0.6}s`,
        animationDelay: `${line.seconds * 0.2}s`,
      }}
    >
      {line.text}
    </span>
  );
}

/** The radio is on and nothing else is playing: the station's icon, then the bars. */
export function RadioCompact({ radio }: { radio: RadioRemote }) {
  const r = radio.state;
  return (
    <div dir="ltr" className="flex h-full items-center justify-between pl-1.5 pr-3.5">
      <StationIcon station={r.station} size={24} radius={8} className={r.playing ? "" : "opacity-60"} />
      <Equalizer playing={r.playing} />
    </div>
  );
}

/** A focus session is running and nothing else is. */
export function TimerCompact({ focus }: { focus: Focus }) {
  const t = useT();
  return (
    <div dir="ltr" className="flex h-full items-center justify-between pl-2 pr-4">
      <span className="flex items-center gap-2">
        <Ring value={focus.progress} size={22} stroke={3} />
        <span className="text-[11.5px] font-semibold capitalize text-white/60">
          {focus.mode === "focus" ? t("Focus") : t("Break")}
        </span>
      </span>
      <span
        className="text-[13px] font-bold tabular-nums"
        style={{ color: focus.running ? "var(--accent)" : "rgba(255,255,255,0.55)" }}
      >
        {mmss(focus.left)}
      </span>
    </div>
  );
}

/** Something is being recorded: for how long, and that it is. */
export function RecCompact({ rec, now }: { rec: Recording; now: number }) {
  const t = useT();
  const { status: s } = rec;
  return (
    <div dir="ltr" className="flex h-full items-center justify-between px-4">
      <span className="flex items-center gap-2 text-[11.5px] font-semibold text-white/60">
        {s.state === "paused" ? (
          <Pause size={12} className="fill-current" />
        ) : (
          <i className={`island-rec-dot ${s.state === "recording" ? "is-live" : ""}`} />
        )}
        {s.state === "saving" ? t("Saving…") : s.what === "voice" ? t("Voice") : t("Screen")}
      </span>
      <span className="text-[13px] font-bold tabular-nums text-white">
        {s.state === "countdown" ? digits(s.left) : mmss(Math.floor(rec.elapsed(now)))}
      </span>
    </div>
  );
}

/** The detached second bubble, when music and a timer run at once. */
export function TimerBubble({ focus }: { focus: Focus }) {
  return (
    <div className="grid h-full w-full place-items-center">
      <Ring value={focus.progress} size={24} stroke={3} />
    </div>
  );
}

/** The volume pop-out: what the keys, the mixer or a scroll just did. */
export function VolumeHud({ v }: { v: Volume | undefined }) {
  const level = v ? (v.muted ? 0 : v.level) : 0;
  const t = useT();
  return (
    <div dir="ltr" className="flex h-full items-center gap-3 px-4">
      <VolumeGlyph v={v} size={16} className="shrink-0 text-white" />
      <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-white/15">
        <div
          className="h-full rounded-full bg-white"
          style={{ width: `${level * 100}%`, transition: "width 140ms ease-out" }}
        />
      </div>
      <span className="w-7 text-right text-[12px] font-bold tabular-nums text-white">
        {v?.muted ? t("Off") : digits(Math.round(level * 100))}
      </span>
    </div>
  );
}

/** Green for the camera, orange for the mic, a struck-out mic while it is muted — at the right end of the pill. */
export function PrivacyDots({ camera, mic, off }: { camera: boolean; mic: boolean; off: boolean }) {
  const t = useT();
  const says = [camera && t("Camera in use"), mic && t("Microphone in use"), off && t("Microphone muted")];
  return (
    <span className="island-privacy" aria-label={says.filter(Boolean).join("، ")}>
      {off && <MicOff size={11} className="text-[#f87171]" />}
      {camera && <i className="island-privacy-dot" style={{ background: CAMERA_TONE, color: CAMERA_TONE }} />}
      {mic && <i className="island-privacy-dot" style={{ background: MIC_TONE, color: MIC_TONE }} />}
    </span>
  );
}
