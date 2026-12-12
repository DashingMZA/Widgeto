import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeftRight, MicVocal, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX,
} from "lucide-react";
import { byLine } from "@/shared/player/protocol";
import { LyricsView } from "@/shared/media/LyricsView";
import type { Track } from "../data/useMedia";
import type { IslandLyrics } from "../data/useLyrics";
import type { VolumeCtl } from "../data/useVolume";
import type { PlayerRemote } from "../data/useIslandPlayer";
import type { MusicTab } from "../data/useMusicTab";
import type { IslandMusicSwitch } from "@/shared/types/settings";
import { appLabel, mmss } from "../lib/format";
import { Art, Equalizer, Slider } from "./parts";
import { VolumeGlyph } from "./glyphs";
import { digits, useT } from "../i18n";

// the list is most of the player's code, and only needed once it is opened
export const loadMusicList = () => import("./MusicList");
const MusicList = lazy(loadMusicList);
export const loadSoundPanel = () => import("./SoundPanel");
const SoundPanel = lazy(loadSoundPanel);

type Repeat = "off" | "all" | "one";

/** One player as the card draws it, whichever it is. */
interface Deck {
  title: string;
  by: string;
  art: string | null;
  tint: string | null;
  playing: boolean;
  error: string | null;
  /** seconds; 0 when not known */
  dur: number;
  /** a live stream, with no timeline to seek in */
  live: boolean;
  /** the playhead at `now`, in seconds */
  positionAt: (now: number) => number;
  canSeek: boolean;
  seek: (sec: number) => void;
  /** null when the player does not say */
  shuffle: boolean | null;
  repeat: Repeat | null;
  can: { shuffle: boolean; repeat: boolean; prev: boolean; next: boolean; toggle: boolean };
  run: (what: "shuffle" | "repeat" | "prev" | "next" | "toggle") => void;
}

/** Widgeto's own player. */
function ownDeck(player: PlayerRemote, t: ReturnType<typeof useT>): Deck {
  const s = player.state;
  const song = s.current;
  const any = s.queue.length > 0;
  return {
    title: song?.title ?? t("Your music"),
    by: song ? byLine(song) || t("Unknown artist") : t("Pick a song or a playlist below"),
    art: player.art,
    tint: player.tint,
    playing: s.playing,
    error: s.error,
    dur: s.durationSec,
    live: false,
    positionAt: player.positionAt,
    canSeek: !!song && s.durationSec > 0,
    seek: (sec) => player.send({ type: "seek", sec }),
    shuffle: s.shuffle,
    repeat: s.repeat,
    can: { shuffle: true, repeat: true, prev: any, next: any, toggle: any },
    run: (what) => player.send({ type: what }),
  };
}

const REPEAT_OF = { none: "off", list: "all", track: "one" } as const;

/** Another app's song, through Windows' media session. */
function systemDeck(track: Track, t: ReturnType<typeof useT>): Deck {
  const m = track.media!;
  // a flag the player did not send means "probably fine", not "disabled"
  const can = (flag: boolean | null | undefined) => flag !== false;
  return {
    title: m.title ?? "",
    by: [m.artist ?? m.album, appLabel(m.app)].filter(Boolean).join(" · ") || t("Unknown artist"),
    art: track.art,
    tint: track.tint,
    playing: m.playing,
    error: null,
    dur: m.durationSec ?? 0,
    live: !m.durationSec,
    positionAt: track.positionAt,
    canSeek: can(m.canSeek),
    seek: (sec) => track.seek(sec),
    shuffle: m.shuffle ?? null,
    repeat: m.repeat ? REPEAT_OF[m.repeat] : null,
    can: {
      shuffle: can(m.canShuffle) && m.shuffle != null,
      repeat: can(m.canRepeat) && m.repeat != null,
      prev: can(m.canPrev),
      next: can(m.canNext),
      toggle: true,
    },
    run: (what) => void track.send(what),
  };
}

export interface MusicPanelProps {
  music: MusicTab;
  player: PlayerRemote;
  track: Track;
  /** the words for another app's song, and for the own player's */
  lyrics: IslandLyrics;
  ownLyrics: IslandLyrics;
  /** reduced motion */
  calm: boolean;
  volume: VolumeCtl;
  /** scrolling over the card turns the volume */
  wheelVolume: boolean;
  /** how to switch players: the switch on the card shows unless it is only the tab */
  musicSwitch: IslandMusicSwitch;
  /** typing in a field holds the island open, as it does for Ask */
  onFocusChange: (focused: boolean) => void;
}

/** How far the wheel has to turn for one step, and how far a step moves the volume. */
const WHEEL_NOTCH = 40;
const WHEEL_STEP = 0.04;
/** Scrolling over these scrolls them, never the volume. */
const SCROLLS = ".island-ask-scroll, .island-lyrics";

/**
 * The Music tab: what is playing — Widgeto's own player or another app's —
 * on a card, with its lyrics when there are some. Your own music (the queue,
 * songs and playlists) and the own player's sound belong to its side of the
 * switch only; another app's song is just the card.
 */
export function MusicPanel({
  music, player, track, lyrics, ownLyrics, calm, volume, wheelVolume, musicSwitch, onFocusChange,
}: MusicPanelProps) {
  const t = useT();
  const own = music.src === "own";
  const deck = own ? ownDeck(player, t) : systemDeck(track, t);
  const lyr = own ? ownLyrics : lyrics;
  const lyricsKey = own ? `own:${player.state.current?.id ?? ""}` : track.key;
  const open = music.listOpen;
  const hasLyrics = !!lyr.found;
  const showLyrics = hasLyrics && lyr.open && !open;

  // the volume the card shows turns with the wheel too, its value in the bubble
  const [ping, setPing] = useState(0);
  const acc = useRef(0);
  // where the own player's volume is heading: a quick run of notches lands
  // before the state comes back, and each one steps on from the last
  const ownVol = useRef(player.state.volume);
  useEffect(() => {
    ownVol.current = player.state.volume;
  }, [player.state.volume]);
  const onWheel = (e: React.WheelEvent) => {
    if (!wheelVolume || (e.target as HTMLElement).closest(SCROLLS)) return;
    e.stopPropagation();
    if (Math.sign(e.deltaY) !== Math.sign(acc.current)) acc.current = 0;
    acc.current += e.deltaY;
    if (Math.abs(acc.current) < WHEEL_NOTCH) return;
    const step = acc.current < 0 ? WHEEL_STEP : -WHEEL_STEP;
    acc.current = 0;
    if (own) {
      const v = Math.round(Math.min(1, Math.max(0, ownVol.current + step)) * 100) / 100;
      ownVol.current = v;
      player.send({ type: "volume", volume: v });
    } else volume.nudge(step);
    setPing((n) => n + 1);
  };

  if (music.soundOpen) {
    return (
      <div className="h-full" onWheel={onWheel}>
        <Suspense fallback={null}>
          <SoundPanel player={player} ping={ping} onBack={() => music.setSoundOpen(false)} />
        </Suspense>
      </div>
    );
  }

  const lyricsBtn = hasLyrics && (
    <button
      className={`island-icon-btn island-icon-sm island-toggle ${showLyrics ? "is-on" : ""}`}
      style={showLyrics && deck.tint ? { color: deck.tint } : undefined}
      title={showLyrics ? t("Hide lyrics") : t("Show lyrics")}
      aria-pressed={showLyrics}
      onClick={() => {
        // the lyrics take the list's place
        if (open) {
          music.setListOpen(false);
          if (!lyr.open) lyr.toggle();
        } else lyr.toggle();
      }}
    >
      <MicVocal size={14} />
    </button>
  );

  const otherName = music.other === "own" ? t("Your music") : appLabel(track.media?.app ?? null) || t("Now playing");
  // with the list open the card is one row, and the title needs the room more than the switch's name
  const switcher = music.other && musicSwitch !== "tab" && (
    <SourceSwitch name={otherName} short={open} onClick={music.flip} />
  );

  const vol = own ? (
    <PlayerVolume player={player} wide={!open} ping={ping} />
  ) : (
    <VolumeControl volume={volume} wide={!open} ping={ping} />
  );

  return (
    <div className="flex h-full flex-col gap-2" onWheel={onWheel}>
      {open ? (
        <CompactCard deck={deck} vol={vol} extra={<>{switcher}{lyricsBtn}</>} />
      ) : (
        <RoomyCard
          deck={deck}
          vol={vol}
          extra={<>{switcher}{lyricsBtn}</>}
          middle={
            showLyrics && (
              <LyricsView
                key={lyricsKey}
                lyrics={lyr.found!}
                index={lyr.index}
                tint={deck.tint ?? "#fff"}
                size={15}
                calm={calm}
                paused={!deck.playing}
                onSeek={deck.canSeek ? deck.seek : undefined}
                browse
                className="island-lyrics my-0.5 min-h-0 flex-1"
              />
            )
          }
        />
      )}
      {music.listShown && (
        <Suspense fallback={<div className="h-6 shrink-0" />}>
          <MusicList
            player={player}
            open={open}
            onOpen={music.setListOpen}
            onFocusChange={onFocusChange}
            onSound={music.toggleSound}
          />
        </Suspense>
      )}
    </div>
  );
}

/** "⇄ Spotify": show the other player on the card; just the arrows when short of room. */
function SourceSwitch({ name, short, onClick }: { name: string; short: boolean; onClick: () => void }) {
  const t = useT();
  const label = t("Show {name}", { name });
  return short ? (
    <button className="island-icon-btn island-icon-sm shrink-0 text-white/60" title={label} aria-label={label} onClick={onClick}>
      <ArrowLeftRight size={13} />
    </button>
  ) : (
    <button className="island-chip island-chip-sm flex max-w-[92px] shrink-0 items-center gap-1" title={label} onClick={onClick}>
      <ArrowLeftRight size={10} className="shrink-0" />
      <span dir="auto" className="truncate">{name}</span>
    </button>
  );
}

function Titles({ deck, big }: { deck: Deck; big?: boolean }) {
  return (
    <div className="min-w-0 flex-1">
      <div dir="auto" className={`truncate text-start font-bold tracking-tight text-white ${big ? "text-[14px]" : "text-[13.5px]"}`}>
        {deck.title}
      </div>
      <div
        dir="auto"
        className={`truncate text-start font-medium ${big ? "text-[11.5px]" : "text-[11px]"}`}
        style={{ color: deck.error ? "#fca5a5" : "rgba(255,255,255,0.5)" }}
      >
        {deck.error ?? deck.by}
      </div>
    </div>
  );
}

/** How often the seek bar moves; small steps, so it runs rather than ticks. */
const SEEK_TICK = 250;

/** Drag to seek, the times either side. */
function Seek({ deck, children }: { deck: Deck; children?: ReactNode }) {
  const t = useT();
  const [scrub, setScrub] = useState<number | null>(null);
  // its own clock: the island's once-a-second `now` is older than a fresh
  // reading, which made the bar step back and forth
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!deck.playing) return;
    const id = setInterval(() => setTick((n) => n + 1), SEEK_TICK);
    return () => clearInterval(id);
  }, [deck.playing]);
  const dur = deck.dur;
  const pos = scrub !== null ? scrub * dur : deck.positionAt(Date.now());
  return (
    <div dir="ltr" className="flex items-center gap-2.5 text-[10px] font-semibold tabular-nums text-white/40">
      <span className={`w-8 ${scrub !== null ? "text-white/85" : ""}`}>{mmss(pos)}</span>
      <div className="flex-1">
        <Slider
          label={t("Seek")}
          value={dur > 0 ? pos / dur : 0}
          colour={deck.tint ?? "#fff"}
          disabled={!deck.canSeek || dur <= 0}
          glide={`${SEEK_TICK}ms linear`}
          onChange={setScrub}
          onCommit={(f) => {
            setScrub(null);
            deck.seek(f * dur);
          }}
        />
      </div>
      <span className="w-8 text-right">-{mmss(Math.max(0, dur - pos))}</span>
      {children}
    </div>
  );
}

/** Shuffle, previous, play, next, repeat: the same order in every language. */
function Transport({ deck, big }: { deck: Deck; big?: boolean }) {
  const t = useT();
  const skip = big ? 16 : 15;
  const play = big ? 15 : 14;
  return (
    <div dir="ltr" className={`flex shrink-0 items-center ${big ? "gap-1" : "gap-0.5"}`}>
      <button
        className={`island-icon-btn island-icon-sm island-toggle ${deck.shuffle ? "is-on" : ""}`}
        title={deck.shuffle ? t("Shuffle on") : t("Shuffle off")}
        disabled={!deck.can.shuffle}
        onClick={() => deck.run("shuffle")}
      >
        <Shuffle size={13} />
      </button>
      <button className="island-icon-btn island-icon-sm" title={t("Previous")} disabled={!deck.can.prev} onClick={() => deck.run("prev")}>
        <SkipBack size={skip} className="fill-current" />
      </button>
      <button
        className="island-play island-play-sm"
        title={deck.playing ? t("Pause") : t("Play")}
        disabled={!deck.can.toggle}
        onClick={() => deck.run("toggle")}
      >
        {deck.playing ? <Pause size={play} className="fill-current" /> : <Play size={play} className="ml-0.5 fill-current" />}
      </button>
      <button className="island-icon-btn island-icon-sm" title={t("Next")} disabled={!deck.can.next} onClick={() => deck.run("next")}>
        <SkipForward size={skip} className="fill-current" />
      </button>
      <button
        className={`island-icon-btn island-icon-sm island-toggle ${deck.repeat && deck.repeat !== "off" ? "is-on" : ""}`}
        title={deck.repeat === "one" ? t("Repeat this track") : deck.repeat === "all" ? t("Repeat all") : t("Repeat off")}
        disabled={!deck.can.repeat}
        onClick={() => deck.run("repeat")}
      >
        {deck.repeat === "one" ? <Repeat1 size={13} /> : <Repeat size={13} />}
      </button>
    </div>
  );
}

/** With the list folded away: a big cover, then the seek bar, then the buttons and the volume. */
function RoomyCard({ deck, vol, extra, middle }: { deck: Deck; vol: ReactNode; extra: ReactNode; middle: ReactNode }) {
  const t = useT();
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-1">
      <div className="flex items-center gap-3">
        <Art src={deck.art} size={46} radius={12} className="island-art-lg" />
        <Titles deck={deck} big />
        {extra}
        <Equalizer playing={deck.playing} colour={deck.tint ?? undefined} height={14} />
      </div>
      {middle}
      {deck.live ? (
        <div className="text-[10px] font-semibold text-white/35">{t("Live · no timeline")}</div>
      ) : (
        <Seek deck={deck} />
      )}
      <div className="flex items-center justify-between">
        <Transport deck={deck} big />
        {vol}
      </div>
    </div>
  );
}

/** With the list open: everything on two rows, to leave the list the room. */
function CompactCard({ deck, vol, extra }: { deck: Deck; vol: ReactNode; extra: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-col gap-2">
      <div className="flex items-center gap-2.5">
        <Art src={deck.art} size={40} radius={11} className="island-art-lg" />
        <Titles deck={deck} />
        {extra}
        {deck.playing && <Equalizer playing colour={deck.tint ?? undefined} height={13} />}
        <Transport deck={deck} />
      </div>
      <Seek deck={deck}>{vol}</Seek>
    </div>
  );
}

const pctTip = (v: number) => digits(`${Math.round(v * 100)}%`);

/** Mute button and a short system-volume slider; the level shows over it as it moves. */
function VolumeControl({ volume, wide, ping }: { volume: VolumeCtl; wide?: boolean; ping: number }) {
  const v = volume.vol;
  const level = v ? (v.muted ? 0 : v.level) : 0;
  const t = useT();
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button
        className="island-icon-btn island-icon-sm text-white/70"
        title={v?.muted ? t("Unmute") : t("Mute")}
        disabled={!v}
        onClick={volume.toggleMute}
      >
        <VolumeGlyph v={v} size={wide ? 14 : 12} />
      </button>
      <div className={wide ? "w-24" : "w-14"}>
        <Slider label={t("Volume")} value={level} disabled={!v} onChange={volume.set} tip={pctTip} ping={ping} />
      </div>
    </div>
  );
}

/** The player's own volume, apart from the system's. */
function PlayerVolume({ player, wide, ping }: { player: PlayerRemote; wide?: boolean; ping: number }) {
  const t = useT();
  const v = player.state.volume;
  const Icon = v === 0 ? VolumeX : v < 0.5 ? Volume1 : Volume2;
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Icon size={wide ? 14 : 12} className="shrink-0 text-white/55" />
      <div className={wide ? "w-24" : "w-14"}>
        <Slider
          label={t("Player volume")}
          value={v}
          colour={player.tint ?? "#fff"}
          tip={pctTip}
          ping={ping}
          onChange={(x) => player.send({ type: "volume", volume: Math.round(x * 100) / 100 })}
        />
      </div>
    </div>
  );
}
