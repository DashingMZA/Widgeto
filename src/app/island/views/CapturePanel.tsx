import {
  AppWindow, AudioLines, ChevronLeft, Circle, ClipboardCopy, Clock3, FolderOpen, Image, Images, Mic, MicOff, Monitor,
  MousePointer2, Pause, Pencil, Pipette, Play, Settings2, Square, Trash2, Undo2, Video, Volume2, X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  copyCapture, listCaptures, muteMic, openCapture, recLevels, renameCapture, revealCapture, shotThumb, trashCapture,
  LIBRARY_EVT, type Capture, type Mic as MicState,
} from "@/shared/ipc/capture";
import { openManagerSettings } from "@/shared/ai/client";
import { openEditor } from "@/shared/editor/open";
import type { CaptureAct } from "@/shared/island/protocol";
import type { CaptureOptions } from "@/shared/types/settings";
import { isTauri } from "@/shared/lib/env";
import { fmtDate } from "@/shared/i18n/format";
import { useTauriEvent } from "../data/bridge";
import { usePoll } from "../data/usePoll";
import { REC_TONE, type CaptureCtl, type CaptureView } from "../data/useCapture";
import { SAMPLE_CAPTURES } from "../data/sample";
import { bytes, mmss, prettyKeys } from "../lib/format";
import { digits, useT } from "../i18n";
import { ColourView } from "./ColourView";

export interface CapturePanelProps {
  view: CaptureView;
  setView: (v: CaptureView) => void;
  cap: CaptureCtl;
  mic: MicState | undefined;
  options: CaptureOptions;
  keys: Record<CaptureAct | "mic", string>;
  now: number;
  onOptions: (patch: Partial<CaptureOptions>) => void;
  /** typing holds the island open */
  onFocusChange: (focused: boolean) => void;
}

export default function CapturePanel(p: CapturePanelProps) {
  if (p.view === "colour") return <ColourView {...p} />;
  if (p.view === "recent") return <RecentView {...p} />;
  return <Home {...p} />;
}

/** The way back, and what this view is. */
export function ViewHeader({ title, onBack, children }: { title: string; onBack: () => void; children?: ReactNode }) {
  const t = useT();
  return (
    <div className="flex h-7 shrink-0 items-center gap-1.5">
      <button className="island-icon-btn island-icon-xs" title={t("Back")} aria-label={t("Back")} onClick={onBack}>
        <ChevronLeft size={15} className="rtl:-scale-x-100" />
      </button>
      <span className="flex-1 text-[12.5px] font-bold text-white">{title}</span>
      {children}
    </div>
  );
}

/* ----------------------------------------------------------------- home */

function Home({ setView, cap, mic, options: o, keys, now, onOptions }: CapturePanelProps) {
  const t = useT();
  const { rec } = cap;
  const onMute = () => {
    if (isTauri()) void muteMic().catch(() => {});
  };
  return (
    <div className="flex h-full flex-col gap-2">
      {rec.active ? (
        <Running cap={cap} now={now} mic={mic} />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-2">
          <Card icon={<Image size={12} />} title={t("Screenshot")} keys={keys.shot}>
            <div className="flex gap-1.5">
              <Go icon={<AppWindow size={13} />} label={t("Area")} title={t("Area or window")} onClick={() => void cap.shot("area", true, cap.delay)} />
              <Go icon={<Monitor size={13} />} label={t("Screen")} onClick={() => void cap.shot("screen", true, cap.delay)} />
            </div>
            <div className="flex items-center gap-1 text-[10px] font-semibold text-white/45">
              <Clock3 size={11} className="me-0.5" />
              {[0, 3, 5].map((s) => (
                <button key={s} className={`island-mini ${cap.delay === s ? "is-on" : ""}`} onClick={() => cap.setDelay(s)}>
                  {s ? t("{n} s", { n: s }) : t("Now")}
                </button>
              ))}
            </div>
          </Card>

          <Card icon={<Video size={12} />} title={t("Record screen")} keys={keys.record}>
            <div className="flex gap-1.5">
              <Go icon={<AppWindow size={13} />} label={t("Area")} title={t("Area or window")} onClick={() => cap.toggle("screen", "area", true)} />
              <Go icon={<Monitor size={13} />} label={t("Screen")} onClick={() => cap.toggle("screen", "screen", true)} />
            </div>
            <div className="flex items-center gap-1">
              <Switch on={o.recMic} label={t("Microphone")} onClick={() => onOptions({ recMic: !o.recMic })}>
                <Mic size={11} />
              </Switch>
              <Switch on={o.recSystem} label={t("System sound")} onClick={() => onOptions({ recSystem: !o.recSystem })}>
                <Volume2 size={11} />
              </Switch>
              <Switch on={o.recCursor} label={t("Pointer")} onClick={() => onOptions({ recCursor: !o.recCursor })}>
                <MousePointer2 size={11} />
              </Switch>
            </div>
          </Card>

          <Card icon={<AudioLines size={12} />} title={t("Record voice")} keys={keys.voice}>
            <div className="flex items-center gap-1.5">
              <Go
                icon={<Circle size={10} className="fill-current" style={{ color: REC_TONE }} />}
                label={t("Start")}
                onClick={() => cap.toggle("voice", "screen", true)}
              />
              <Switch on={o.voiceSystem} label={t("System sound")} onClick={() => onOptions({ voiceSystem: !o.voiceSystem })}>
                <Volume2 size={11} />
              </Switch>
              {mic?.muted && <span className="truncate text-[10px] font-semibold text-[#fbbf24]">{t("Mic is muted")}</span>}
            </div>
          </Card>

          <Card icon={<Pipette size={12} />} title={t("Colour")} keys={keys.colour}>
            <div className="flex gap-1.5">
              <Go icon={<Pipette size={13} />} label={t("Pick")} onClick={() => void cap.colour(true)} />
              <Go label={t("Palettes")} title={t("Palettes and mixes")} onClick={() => setView("colour")} />
            </div>
          </Card>
        </div>
      )}

      <div className="flex h-7 shrink-0 items-center gap-1.5">
        <button
          className={`island-mini island-mini-lg ${mic?.muted ? "is-alert" : ""}`}
          disabled={!mic?.present}
          title={[t("Mute every microphone"), prettyKeys(keys.mic)].filter(Boolean).join(" · ")}
          aria-pressed={!!mic?.muted}
          onClick={onMute}
        >
          {mic?.muted ? <MicOff size={12} /> : <Mic size={12} />}
          {!mic?.present ? t("No microphone") : mic.muted ? t("Microphone off") : t("Microphone on")}
        </button>
        <span className="flex-1" />
        <button className="island-mini island-mini-lg" onClick={() => setView("recent")}>
          <Images size={12} />
          {t("Recent")}
        </button>
        <button
          className="island-icon-btn island-icon-xs"
          title={t("Capture settings")}
          aria-label={t("Capture settings")}
          onClick={() => void openManagerSettings("capture").catch(() => {})}
        >
          <Settings2 size={13} />
        </button>
      </div>
    </div>
  );
}

function Card({ icon, title, keys, children }: { icon: ReactNode; title: string; keys: string; children: ReactNode }) {
  return (
    <div className="island-stat justify-between gap-1.5">
      <div className="island-stat-label">
        {icon} {title}
        <span dir="ltr" className="ms-auto text-[9.5px] text-white/30">
          {prettyKeys(keys)}
        </span>
      </div>
      {children}
    </div>
  );
}

function Go({ icon, label, title, onClick }: { icon?: ReactNode; label: string; title?: string; onClick: () => void }) {
  return (
    <button className="island-go" title={title} onClick={onClick}>
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
}

function Switch({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button className={`island-mini ${on ? "is-on" : ""}`} title={label} aria-label={label} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

/* -------------------------------------------------------------- running */

function Running({ cap, now, mic }: { cap: CaptureCtl; now: number; mic: MicState | undefined }) {
  const t = useT();
  const { status: s, elapsed } = cap.rec;
  const paused = s.state === "paused";
  return (
    <div className="island-stat min-h-0 flex-1 items-center justify-center gap-2.5">
      <div className="flex items-center gap-2 text-[11.5px] font-semibold text-white/60">
        <i className={`island-rec-dot ${s.state === "recording" ? "is-live" : ""}`} />
        {s.state === "countdown"
          ? t("Starting…")
          : s.state === "saving"
            ? t("Saving…")
            : paused
              ? t("Paused")
              : s.what === "voice"
                ? t("Recording voice")
                : t("Recording the screen")}
      </div>
      <div className="text-[38px] leading-none font-bold tabular-nums text-white">
        {s.state === "countdown" ? digits(s.left) : mmss(Math.floor(elapsed(now)))}
      </div>
      {(s.mic || s.system) && s.state === "recording" && <RecMeters mic={s.mic ? mic : null} system={s.system} />}
      <div dir="ltr" className="flex items-center gap-2">
        {(s.state === "recording" || paused) && (
          <button
            className="island-icon-btn island-icon-btn-bg"
            title={paused ? t("Resume") : t("Pause")}
            aria-label={paused ? t("Resume") : t("Pause")}
            onClick={cap.pause}
          >
            {paused ? <Play size={14} className="fill-current" /> : <Pause size={14} className="fill-current" />}
          </button>
        )}
        <button className="island-pill-btn" disabled={s.state === "saving"} onClick={cap.stop}>
          {s.state === "countdown" ? <X size={13} /> : <Square size={11} className="fill-current" />}
          {s.state === "countdown" ? t("Cancel") : t("Stop")}
        </button>
      </div>
    </div>
  );
}

/**
 * How loud each source is, asked for only while it can be seen. One look for
 * both: each look takes the loudest since the one before.
 */
function RecMeters({ mic, system }: { mic: MicState | undefined | null; system: boolean }) {
  const { data } = usePoll(recLevels, 120, isTauri(), { mic: 0.5, system: 0.3 });
  return (
    <div className="flex items-center gap-4">
      {mic !== null && (
        <RecMeter v={data?.mic ?? 0} icon={mic?.muted ? <MicOff size={12} className="text-[#fbbf24]" /> : <Mic size={12} />} />
      )}
      {system && <RecMeter v={data?.system ?? 0} icon={<Volume2 size={12} />} />}
    </div>
  );
}

function RecMeter({ v, icon }: { v: number; icon: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-white/60">
      {icon}
      <span dir="ltr" className="h-1 w-20 overflow-hidden rounded-full bg-white/12">
        <span
          className="block h-full origin-left rounded-full bg-white/80 transition-transform duration-100"
          // loudness is heard on a curve; the square root is close enough for a meter
          style={{ transform: `scaleX(${Math.sqrt(v)})` }}
        />
      </span>
    </span>
  );
}

/* --------------------------------------------------------------- recent */

/** How long a deleted capture can still be brought back. */
const UNDO_MS = 5000;

function RecentView({ setView, onFocusChange }: CapturePanelProps) {
  const t = useT();
  const [list, setList] = useState<Capture[] | null>(isTauri() ? null : SAMPLE_CAPTURES);
  const read = () => {
    if (isTauri()) void listCaptures().then(setList, () => setList([]));
  };
  useEffect(read, []);
  useTauriEvent<null>(LIBRARY_EVT, read);

  /* A delete waits a moment before it reaches the Recycle Bin, so it can be undone right here. */
  const [leaving, setLeaving] = useState<number[]>([]);
  const [failed, setFailed] = useState<Record<number, string>>({});
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const settle = (id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
  };
  const commit = (id: number) => {
    settle(id);
    const done = () => setLeaving((l) => l.filter((x) => x !== id));
    if (!isTauri()) {
      setList((l) => l && l.filter((c) => c.id !== id));
      return done();
    }
    void trashCapture(id).then(
      () => {
        setList((l) => l && l.filter((c) => c.id !== id));
        done();
      },
      (why) => {
        setFailed((f) => ({ ...f, [id]: why === "gone" ? t("The file is gone") : t("Couldn’t delete it") }));
        done();
      },
    );
  };
  const remove = (id: number) => {
    setLeaving((l) => [...l, id]);
    timers.current.set(id, setTimeout(() => commit(id), UNDO_MS));
  };
  const undo = (id: number) => {
    settle(id);
    setLeaving((l) => l.filter((x) => x !== id));
  };
  // closing the island or leaving the list does what was asked, without waiting
  useEffect(() => {
    const all = timers.current;
    return () => {
      for (const [id, timer] of all) {
        clearTimeout(timer);
        if (isTauri()) void trashCapture(id).catch(() => {});
      }
      all.clear();
    };
  }, []);
  return (
    <div className="flex h-full flex-col gap-2">
      <ViewHeader title={t("Recent captures")} onBack={() => setView("home")} />
      <div className="island-ask-scroll -me-2 min-h-0 flex-1 overflow-y-auto pe-2">
        {list && list.length === 0 && (
          <div className="grid h-full place-items-center text-[11.5px] font-medium text-white/45">
            {t("Nothing captured yet")}
          </div>
        )}
        {list?.map((c) =>
          leaving.includes(c.id) ? (
            <Gone key={c.id} c={c} onUndo={() => undo(c.id)} />
          ) : (
            <Row key={c.id} c={c} error={failed[c.id]} onFocusChange={onFocusChange} onDelete={() => remove(c.id)} />
          ),
        )}
      </div>
    </div>
  );
}

/** A deleted capture, for as long as it can still be brought back. */
function Gone({ c, onUndo }: { c: Capture; onUndo: () => void }) {
  const t = useT();
  const undo = useRef<HTMLButtonElement>(null);
  // the delete button is gone, so the keyboard lands on the way back
  useEffect(() => {
    const lost = !document.activeElement || document.activeElement === document.body;
    if (lost) undo.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="island-row island-gone" role="status">
      <span className="opacity-35 grayscale">
        <Thumb c={c} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] font-semibold text-white/70">{t("Deleted")}</span>
        <span dir="auto" className="block truncate text-[10px] font-medium text-white/35 line-through">
          {c.name}
        </span>
      </span>
      <button ref={undo} className="island-mini island-mini-lg" onClick={onUndo}>
        <Undo2 size={12} className="rtl:-scale-x-100" />
        {t("Undo")}
      </button>
      <i className="island-gone-time" style={{ animationDuration: `${UNDO_MS}ms` }} aria-hidden />
    </div>
  );
}

function Row({ c, error, onFocusChange, onDelete }: {
  c: Capture;
  error?: string;
  onFocusChange: (f: boolean) => void;
  onDelete: () => void;
}) {
  const t = useT();
  const [naming, setNaming] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const run = (what: Promise<unknown>, done?: string) =>
    void what.then(
      () => done && setNote(done),
      (why) =>
        setNote(
          why === "gone" ? t("The file is gone") : why === "name" ? t("That name can’t be used") : t("That didn’t work"),
        ),
    );
  const rename = () => {
    const name = naming?.trim();
    setNaming(null);
    onFocusChange(false);
    if (name && name !== c.name) run(renameCapture(c.id, name));
  };

  const meta = [
    c.kind === "voice" ? null : digits(`${c.w}×${c.h}`),
    c.kind === "shot" ? null : mmss(c.secs),
    bytes(c.bytes),
    fmtDate(new Date(c.at), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className="island-row group"
      onKeyDown={(e) => {
        // the usual key for it, unless a name is being typed
        if (e.key === "Delete" && naming === null) onDelete();
      }}
    >
      <Thumb c={c} />
      <button className="min-w-0 flex-1 text-start" onClick={() => run(openCapture(c.id))} disabled={naming !== null}>
        {naming === null ? (
          <span dir="auto" className="block truncate text-start text-[12px] font-semibold text-white">{c.name}</span>
        ) : (
          <input
            autoFocus
            dir="auto"
            value={naming}
            aria-label={t("Name")}
            onChange={(e) => setNaming(e.target.value)}
            onFocus={(e) => {
              onFocusChange(true);
              const dot = e.target.value.lastIndexOf(".");
              e.target.setSelectionRange(0, dot > 0 ? dot : e.target.value.length);
            }}
            onBlur={rename}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                e.stopPropagation();
                setNaming(null);
                onFocusChange(false);
              }
            }}
            className="w-full rounded bg-white/10 px-1 text-[12px] font-semibold text-white outline-none"
          />
        )}
        <span className="block truncate text-[10px] font-medium text-white/40">{note ?? error ?? meta}</span>
      </button>
      <span className="flex shrink-0 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        {c.kind === "shot" && (
          <Act label={t("Edit")} onClick={() => void openEditor(c.id)}>
            <Pencil size={12} />
          </Act>
        )}
        <Act label={t("Copy")} onClick={() => run(copyCapture(c.id), t("Copied"))}>
          <ClipboardCopy size={12} />
        </Act>
        <Act label={t("Show in folder")} onClick={() => run(revealCapture(c.id))}>
          <FolderOpen size={12} />
        </Act>
        <Act label={t("Rename")} onClick={() => setNaming(c.name)}>
          <span className="text-[11px] font-bold">Aa</span>
        </Act>
        <i className="mx-0.5 my-auto h-3.5 w-px bg-white/12" aria-hidden />
        <Act label={t("Delete")} danger onClick={onDelete}>
          <Trash2 size={12} />
        </Act>
      </span>
    </div>
  );
}

function Act({ label, danger, onClick, children }: { label: string; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      className={`island-icon-btn island-icon-xs ${danger ? "island-danger" : ""}`}
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** The picture itself for a screenshot, read only once its row can be seen. */
function Thumb({ c }: { c: Capture }) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || c.kind !== "shot" || !isTauri()) return;
    const eye = new IntersectionObserver((seen) => {
      if (!seen.some((s) => s.isIntersecting)) return;
      eye.disconnect();
      void shotThumb(c.id).then(setSrc, () => {});
    });
    eye.observe(el);
    return () => eye.disconnect();
    // saved again after an edit: the bytes change
  }, [c.id, c.kind, c.bytes]);
  const I = c.kind === "shot" ? Image : c.kind === "video" ? Video : AudioLines;
  return (
    <div ref={ref} className="grid h-8 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/8 text-white/50">
      {src ? <img src={src} alt="" draggable={false} className="size-full object-cover" /> : <I size={14} />}
    </div>
  );
}
