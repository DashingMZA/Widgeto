import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Music, Pause, Play, Radio, Repeat, Repeat1, Shuffle, SkipBack, SkipForward } from "lucide-react";
import { Scrubber } from "../ui/Scrubber";
import { useMedia } from "../data/useLocalStats";
import { fetchMediaArt, mediaControl, mediaSeek, type Lyrics, type MediaAction, type MediaNow } from "@/shared/ipc/commands";
import { useCoverArt } from "@/shared/media/useCoverArt";
import { usePlayhead, type MediaReading } from "@/shared/media/playhead";
import { LyricsView } from "@/shared/media/LyricsView";
import { useLyricIndex, useLyrics } from "@/shared/media/useLyrics";
import { isTauri } from "@/shared/lib/env";
import { usePageVisible } from "../lib/visibility";
import { mmss } from "../lib/format";
import { bySize, isSm } from "../lib/scale";
import { TILE } from "@/shared/widgets/kinds";
import { useWidgetConfig, useWidgetPrefs } from "../prefs";
import { saveConfig } from "../lib/saveConfig";
import type { WidgetBodyProps } from "./props";
import RadioView from "./RadioView";
import { digits, useT } from "../i18n";

/** Players whose id says little about what people call them. */
const KNOWN_APPS: [RegExp, string][] = [
  [/zunemusic/i, "Media Player"],
  [/zunevideo/i, "Films & TV"],
  [/spotify/i, "Spotify"],
  [/msedge|microsoftedge/i, "Edge"],
  [/chrome/i, "Chrome"],
  [/firefox/i, "Firefox"],
  [/opera/i, "Opera"],
  [/brave/i, "Brave"],
  [/telegram/i, "Telegram"],
  [/vlc/i, "VLC"],
  [/foobar/i, "foobar2000"],
  [/aimp/i, "AIMP"],
  [/applemusic|itunes/i, "Apple Music"],
  [/tidal/i, "TIDAL"],
  [/deezer/i, "Deezer"],
  [/youtube/i, "YouTube"],
];

/** Turns "Spotify.exe" / an AUMID into something worth showing. */
function appLabel(id: string | null | undefined) {
  if (!id) return null;
  const known = KNOWN_APPS.find(([re]) => re.test(id));
  if (known) return known[1];
  const last = id.split("!").pop() ?? id;
  // "Vendor.Product" ids read best as their last part
  const name = last.replace(/\.exe$/i, "").replace(/^App$/i, "").split(".").pop() ?? "";
  // some players register as a bare hash; that is not a name
  return !name || /^[0-9A-F]{12,}$/i.test(name) ? null : name;
}

/**
 * Either follows the system media session — whatever is actually playing,
 * Spotify, a browser tab, a local player — or is a remote for Widgeto's own
 * radio. The corner button flips between the two.
 */
export default function MusicWidget({ size }: WidgetBodyProps) {
  const t = useT();
  const cfg = useWidgetConfig("music");
  const radio = cfg.source === "radio";
  // kept out of the top-end corner, where the tile's own controls appear
  const switcher = (
    <button
      data-nodrag
      onClick={() => void saveConfig("music", { source: radio ? "media" : "radio" })}
      title={radio ? t("Follow system media") : t("Switch to radio")}
      className="grid size-5 shrink-0 place-items-center rounded-full opacity-40 transition-opacity hover:opacity-100"
      style={radio ? { color: "var(--accent)" } : undefined}
    >
      {radio ? <Radio size={13} /> : <Music size={12} />}
    </button>
  );
  return (
    <div className="relative h-full w-full">
      {radio ? (
        <>
          <RadioView size={size} />
          <div className="absolute top-2.5 start-2.5 z-10">{switcher}</div>
        </>
      ) : (
        <MediaView size={size} refreshSec={cfg.refreshSec} lyrics={cfg.lyrics} switcher={switcher} />
      )}
    </div>
  );
}

/** Outside the app there is no media session; show a made-up track instead. */
const SAMPLE: MediaNow = {
  playing: true,
  title: "Midnight Drive",
  artist: "Neon Coast",
  album: "Afterglow",
  app: "Spotify.exe",
  positionSec: 71,
  durationSec: 214,
  shuffle: false,
  repeat: "list",
};
const SAMPLE_LYRICS: Lyrics = {
  synced: true,
  instrumental: false,
  lines: (
    [
      [0, ""],
      [66, "City lights are running late"],
      [71, "Chasing every colour home"],
      [75, "Hold the wheel and let it wait"],
      [79, "All the quiet miles of chrome"],
      [84, ""],
      [92, "Midnight never felt so wide"],
      [97, "Stay a little on this side"],
    ] as const
  ).map(([t, text]) => ({ t, text })),
};
const SAMPLE_ART =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff4dd8"/><stop offset="1" stop-color="#5b3cff"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><circle cx="44" cy="22" r="10" fill="#ffd36b" opacity=".9"/></svg>`,
  );

/**
 * Re-renders every `ms` while `active` and the tile is on screen — the clock
 * the playhead is read against.
 */
function useTicker(active: boolean, ms: number) {
  const visible = usePageVisible();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active || !visible) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [active, visible, ms]);
  return now;
}

function Equalizer({ playing, height }: { playing: boolean; height: number }) {
  return (
    <span className={`music-eq inline-flex items-end gap-[2px] ${playing ? "" : "is-paused"}`} style={{ height }}>
      {[0.9, 0.55, 1, 0.7].map((h, i) => (
        <span key={i} style={{ height: `${h * 100}%`, animationDelay: `${i * -0.225}s` }} />
      ))}
    </span>
  );
}

function Cover({ src, size, tint }: { src: string | null; size: number; tint: string }) {
  const radius = Math.round(size * 0.22);
  return src ? (
    <img
      src={src}
      alt=""
      draggable={false}
      width={size}
      height={size}
      className="shrink-0 object-cover shadow-[0_6px_18px_-6px_rgba(0,0,0,0.55)]"
      style={{ width: size, height: size, borderRadius: radius }}
    />
  ) : (
    <span
      className="grid shrink-0 place-items-center"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: `color-mix(in srgb, ${tint} 22%, transparent)`,
        color: tint,
      }}
    >
      <Music size={Math.round(size * 0.4)} />
    </span>
  );
}

/** The system media session: cover, a seek bar you can drag, and transport. */
function MediaView({
  size,
  refreshSec,
  lyrics: wantLyrics,
  switcher,
}: Pick<WidgetBodyProps, "size"> & { refreshSec: number; lyrics: boolean; switcher: ReactNode }) {
  const t = useT();
  const live = isTauri();
  const q = useMedia(refreshSec);
  const { refetch } = q;
  // the sample was "read" when the widget appeared
  const [shownAt] = useState(() => Date.now());
  const reading: MediaReading | undefined = live ? q.data : { ...SAMPLE, startedAt: shownAt, readAt: shownAt };
  const data: MediaNow | undefined = reading;
  const small = isSm(size);

  const title = data?.title ?? null;
  const key = title ? `${title}\u001f${data?.artist ?? ""}\u001f${data?.app ?? ""}` : null;
  const cover = useCoverArt(key, () => (live ? fetchMediaArt() : Promise.resolve(SAMPLE_ART)));
  const tint = cover.tint ?? "var(--accent)";

  const head = usePlayhead(reading, key);
  const playing = head.playing;
  const dur = data?.durationSec ?? 0;
  // tick about once per pixel of bar: a long track barely moves in a second,
  // a short one moves several pixels — either way the bar steps a pixel at a
  // time, with no easing to trail behind
  const pad = bySize(size, 14, 16, 18);
  const barPx = TILE[size][0] - pad * 2;
  const tickMs = dur > 0 ? Math.min(1000, Math.max(120, Math.round((dur * 1000) / barPx))) : 1000;
  const now = useTicker(playing && dur > 0, tickMs);
  const pos = head.positionAt(now);
  const [scrub, setScrub] = useState<number | null>(null);

  const { lowMemory, reduceMotion } = useWidgetPrefs();
  const found = useLyrics(key, data, wantLyrics, live ? undefined : () => Promise.resolve(SAMPLE_LYRICS));
  const visible = usePageVisible();
  const line = useLyricIndex(found, head.positionAt, playing && visible);

  // the source needs a beat to report what changed — and some (Spotify) a
  // second beat — so look twice; never into an unmounted widget
  const settle = useRef<ReturnType<typeof setTimeout>[]>([]);
  const resync = () => {
    settle.current.forEach(clearTimeout);
    settle.current = [300, 1200].map((ms) => setTimeout(() => void refetch(), ms));
  };
  useEffect(() => () => settle.current.forEach(clearTimeout), []);

  const send = async (a: MediaAction) => {
    const done = a === "toggle" ? head.act((cur) => ({ playing: !cur.playing })) : null;
    if (!live) return;
    try {
      await mediaControl(a);
    } catch {
      /* nothing is playing, or the source refused the command */
    }
    done?.();
    resync();
  };

  const seek = async (fraction: number) => {
    const done = head.act(() => ({ pos: fraction * dur }));
    if (!live) return;
    try {
      await mediaSeek(fraction * dur);
    } catch {
      /* the player does not take seeks after all; the next reading says so */
    }
    done();
    resync();
  };

  // a flag the player did not send means "probably fine", not "disabled"
  const can = (flag: boolean | null | undefined) => flag !== false;
  const shown = scrub !== null ? scrub * dur : pos;
  const art = bySize(size, 42, 54, 68);
  const app = appLabel(data?.app);
  const byline = data?.artist ?? data?.album ?? null;
  const repeat = data?.repeat ?? "none";
  const iconSm = small ? 13 : 15;

  if (!title) {
    return (
      <div className="relative flex h-full w-full flex-col items-center justify-center gap-1 p-4 text-center">
        <div className="absolute top-2.5 start-2.5">{switcher}</div>
        <Music size={small ? 18 : 22} className="dimmer mb-1" />
        <div className="dim text-[11.5px] font-semibold">{t("Nothing playing")}</div>
        {!small && <div className="dimmer text-[10px] font-medium">{t("Start a track to control it here")}</div>}
      </div>
    );
  }

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden"
      style={{ padding: pad, "--music-tint": tint } as CSSProperties}
    >
      {cover.src && <div className="music-wash" style={{ backgroundImage: `url("${cover.src}")` }} />}

      {/* what is playing */}
      <div className="relative flex min-w-0 items-center gap-2.5">
        <Cover src={cover.src} size={art} tint={tint} />
        <div className="min-w-0 flex-1">
          <div
            dir="auto"
            className="line-clamp-2 text-start font-bold tracking-tight"
            style={{ fontSize: bySize(size, 12, 13, 14.5), lineHeight: 1.2 }}
            title={title}
          >
            {title}
          </div>
          {byline && (
            <div dir="auto" className="dim mt-0.5 truncate text-start text-[10.5px] font-medium">
              {byline}
            </div>
          )}
          {!small && (app || playing) && (
            <div className="dimmer mt-1 flex items-center gap-1.5 text-[9.5px] font-semibold">
              <span style={{ color: tint }}>
                <Equalizer playing={playing} height={8} />
              </span>
              {app && <span className="truncate">{app}</span>}
            </div>
          )}
        </div>
        <div className="self-end">{switcher}</div>
      </div>

      {/* the words, in the room between the two; untimed ones could not follow along */}
      {found?.synced ? (
        <LyricsView
          key={key}
          lyrics={found}
          index={line}
          tint={tint}
          size={bySize(size, 11, 13, 14.5)}
          anchor={0.5}
          solo={small}
          flat={lowMemory}
          calm={reduceMotion}
          paused={!playing}
          className="my-1 min-h-1 flex-1"
        />
      ) : (
        <div className="min-h-1 flex-1" />
      )}

      {/* where it is: drag or click to seek */}
      {dur > 0 ? (
        <div className="relative">
          <Scrubber
            label={t("Seek")}
            value={dur > 0 ? pos / dur : 0}
            colour={tint}
            disabled={!can(data?.canSeek)}
            onScrub={setScrub}
            onSeek={(f) => void seek(f)}
          />
          <div dir="ltr" className="dimmer flex justify-between text-[9px] font-semibold tabular-nums">
            <span style={scrub !== null ? { color: tint, opacity: 1 } : undefined}>{digits(mmss(shown))}</span>
            <span>-{digits(mmss(Math.max(0, dur - shown)))}</span>
          </div>
        </div>
      ) : (
        <div className="dimmer relative text-[9.5px] font-semibold">{t("Live · no timeline")}</div>
      )}

      {/* transport reads left to right in every language */}
      <div
        dir="ltr"
        className={`relative mt-1.5 flex shrink-0 items-center ${small ? "justify-center gap-3" : "justify-between px-1"}`}
        data-nodrag
      >
        {!small && (
          <button
            onClick={() => void send("shuffle")}
            disabled={!can(data?.canShuffle) || data?.shuffle == null}
            className={`music-toggle ${data?.shuffle ? "is-on" : ""}`}
            title={data?.shuffle ? t("Shuffle on") : t("Shuffle off")}
          >
            <Shuffle size={13} />
          </button>
        )}
        <button
          onClick={() => void send("prev")}
          disabled={!can(data?.canPrev)}
          className="dim transition-opacity hover:opacity-100 disabled:opacity-20"
          title={t("Previous")}
        >
          <SkipBack size={iconSm} className="fill-current" />
        </button>
        <button
          onClick={() => void send("toggle")}
          className="music-play grid place-items-center rounded-full transition-transform hover:scale-105 active:scale-95"
          style={{ width: bySize(size, 30, 34, 38), height: bySize(size, 30, 34, 38) }}
          title={playing ? t("Pause") : t("Play")}
        >
          {playing ? (
            <Pause size={iconSm} className="fill-current" />
          ) : (
            <Play size={iconSm} className="ml-0.5 fill-current" />
          )}
        </button>
        <button
          onClick={() => void send("next")}
          disabled={!can(data?.canNext)}
          className="dim transition-opacity hover:opacity-100 disabled:opacity-20"
          title={t("Next")}
        >
          <SkipForward size={iconSm} className="fill-current" />
        </button>
        {!small && (
          <button
            onClick={() => void send("repeat")}
            disabled={!can(data?.canRepeat) || data?.repeat == null}
            className={`music-toggle ${repeat !== "none" ? "is-on" : ""}`}
            title={repeat === "track" ? t("Repeat this track") : repeat === "list" ? t("Repeat all") : t("Repeat off")}
          >
            {repeat === "track" ? <Repeat1 size={13} /> : <Repeat size={13} />}
          </button>
        )}
      </div>
    </div>
  );
}
