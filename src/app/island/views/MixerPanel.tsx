import { AppWindow, Bell, Check, ChevronDown, Headphones, Mic, MicOff, Radio, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { launchIcon } from "@/shared/ipc/commands";
import {
  mixerLevels, readMixer, resetMixer, routeApp, setDefaultDevice, setMixApp, setMixDevice,
  type MixApp, type MixChange, type MixDevice, type Mixer,
} from "@/shared/ipc/mixer";
import { isTauri } from "@/shared/lib/env";
import { useCoalesced } from "../data/useCoalesced";
import { usePoll } from "../data/usePoll";
import { SAMPLE_MIXER } from "../data/sample";
import { digits, useT } from "../i18n";
import { Slider } from "./parts";

/** How often the list of programs and devices is looked at. */
const LOOK_MS = 1000;
/** The meters: fifteen times a second reads as smooth. */
const METER_MS = 66;
/** After a change here, readings taken before it are ignored for this long. */
const ECHO_MS = 1200;

/* --------------------------------------------------------------- meters */

/**
 * The meters are moved straight in the page rather than through React: at
 * fifteen a second, rendering the whole panel for them would be most of its cost.
 *
 * They glide by script, not by a CSS transition: a transition that stops and
 * starts with every reading makes the browser lift the rows under it into
 * layers of their own and drop them again, and the text shakes as it does.
 */
type Meters = Map<string, HTMLElement>;
const MeterContext = createContext<Meters>(new Map());

/** How much of the way to the reading a meter goes each frame. */
const METER_EASE = 0.35;

function useMeters(): Meters {
  const [meters] = useState<Meters>(() => new Map());
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let frame = 0;
    const target = new Map<string, number>();
    const shown = new Map<string, number>();
    const step = () => {
      frame = 0;
      let moving = false;
      target.forEach((to, id) => {
        const from = shown.get(id) ?? 0;
        const next = Math.abs(to - from) < 0.002 ? to : from + (to - from) * METER_EASE;
        if (next !== to) moving = true;
        if (next === from) return;
        shown.set(id, next);
        const el = meters.get(id);
        if (el) el.style.transform = `scaleX(${next.toFixed(3)})`;
      });
      if (moving && alive) frame = requestAnimationFrame(step);
    };
    const set = (id: string, peak: number) => target.set(id, Math.sqrt(peak));
    const run = async () => {
      try {
        const l = isTauri()
          ? await mixerLevels()
          : { devices: SAMPLE_MIXER.outputs.map((d): [string, number] => [d.id, Math.random() * 0.5]), apps: SAMPLE_MIXER.apps.map((a): [string, number] => [a.id, a.active ? Math.random() * 0.5 : 0]) };
        l.devices.forEach(([id, p]) => set(id, p));
        l.apps.forEach(([id, p]) => set(id, p));
        if (!frame && alive) frame = requestAnimationFrame(step);
      } catch {
        /* the next look may do better */
      }
      if (alive) timer = setTimeout(run, METER_MS);
    };
    void run();
    return () => {
      alive = false;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [meters]);
  return meters;
}

function Meter({ id }: { id: string }) {
  const meters = useContext(MeterContext);
  const ref = useCallback(
    (el: HTMLElement | null) => {
      if (el) meters.set(id, el);
      else meters.delete(id);
    },
    [meters, id],
  );
  return (
    <span dir="ltr" className="block h-[3px] overflow-hidden rounded-full bg-white/6">
      <span ref={ref} className="island-meter" />
    </span>
  );
}

/* ---------------------------------------------------------------- panel */

export default function MixerPanel() {
  const t = useT();
  const live = isTauri();
  const { data, refresh } = usePoll<Mixer>(readMixer, LOOK_MS, live, live ? undefined : SAMPLE_MIXER);
  const meters = useMeters();
  // which list is unfolded: "out", "in" or a program's id
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) => setOpen((o) => (o === id ? null : id));
  const act = (what: Promise<unknown>) => void what.catch(() => {}).then(refresh);

  if (!data) {
    return <div className="grid h-full place-items-center text-[11.5px] font-medium text-white/45">{t("Looking…")}</div>;
  }
  const mainOut = data.outputs.find((d) => d.default) ?? data.outputs[0];
  const mainIn = data.inputs.find((d) => d.default) ?? data.inputs[0];
  const makeDefault = (d: MixDevice) => {
    setOpen(null);
    if (live) act(setDefaultDevice(d.id));
  };

  return (
    <MeterContext.Provider value={meters}>
      <div className="island-ask-scroll -me-2 h-full overflow-y-auto pe-2">
        <Heading label={t("Output")} />
        {mainOut ? (
          <Device
            d={mainOut}
            icon={(muted) => (muted ? <VolumeX size={14} /> : <Headphones size={14} />)}
            more={data.outputs.length > 1 && data.canDefault}
            open={open === "out"}
            onMore={() => toggle("out")}
          />
        ) : (
          <Empty>{t("No output device")}</Empty>
        )}
        {open === "out" && (
          <Choose
            label={t("Default output")}
            items={data.outputs.map((d) => ({ id: d.id, name: d.name, on: d.default }))}
            onPick={(id) => makeDefault(data.outputs.find((d) => d.id === id)!)}
          />
        )}

        <Heading label={t("Apps")}>
          <button
            className="island-mini"
            title={t("Every app back to 100%")}
            onClick={() => live && act(resetMixer())}
          >
            <RotateCcw size={10} /> {t("Reset")}
          </button>
        </Heading>
        {data.apps.length === 0 && <Empty>{t("Nothing has played yet")}</Empty>}
        {data.apps.map((a) => (
          <div key={a.id}>
            <Program
              a={a}
              sent={a.output && a.output !== mainOut?.id ? data.outputs.find((d) => d.id === a.output)?.name : undefined}
              more={data.canRoute && data.outputs.length > 1 && a.kind !== "system"}
              open={open === a.id}
              onMore={() => toggle(a.id)}
            />
            {open === a.id && (
              <Choose
                label={t("Plays on")}
                items={[
                  { id: "", name: t("Default output"), on: !a.output },
                  ...data.outputs.map((d) => ({ id: d.id, name: d.name, on: a.output === d.id })),
                ]}
                onPick={(id) => {
                  setOpen(null);
                  if (live) act(routeApp(a.id, id || null));
                }}
              />
            )}
          </div>
        ))}

        <Heading label={t("Input")} />
        {mainIn ? (
          <Device
            d={mainIn}
            icon={(muted) => (muted ? <MicOff size={14} /> : <Mic size={14} />)}
            more={data.inputs.length > 1 && data.canDefault}
            open={open === "in"}
            onMore={() => toggle("in")}
          />
        ) : (
          <Empty>{t("No microphone")}</Empty>
        )}
        {open === "in" && (
          <Choose
            label={t("Default microphone")}
            items={data.inputs.map((d) => ({ id: d.id, name: d.name, on: d.default }))}
            onPick={(id) => makeDefault(data.inputs.find((d) => d.id === id)!)}
          />
        )}
      </div>
    </MeterContext.Provider>
  );
}

function Heading({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div className="flex h-6 items-center text-[10.5px] font-semibold text-white/45 [&:not(:first-child)]:mt-1.5">
      <span className="flex-1">{label}</span>
      {children}
    </div>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <div className="py-1 text-[11.5px] font-medium text-white/40">{children}</div>
);

/* ----------------------------------------------------------------- rows */

/** The level as this panel last set it, until readings catch up with it. */
function useLevel(level: number, muted: boolean, write: (c: MixChange) => Promise<unknown>) {
  const [local, setLocal] = useState<Required<MixChange> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const send = useCoalesced(write);
  const now = local ?? { level, muted };
  // both every time, so one waiting to be sent never loses the other
  const put = (next: Required<MixChange>) => {
    setLocal(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setLocal(null), ECHO_MS);
    if (isTauri()) send(next);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    ...now,
    set: (l: number) => {
      const v = Math.round(l * 100) / 100;
      put({ level: v, muted: v > 0 ? false : now.muted });
    },
    mute: () => put({ ...now, muted: !now.muted }),
  };
}

type Vol = ReturnType<typeof useLevel>;

function Device({ d, icon, more, open, onMore }: {
  d: MixDevice;
  icon: (muted: boolean) => ReactNode;
  more: boolean;
  open: boolean;
  onMore: () => void;
}) {
  const t = useT();
  const v = useLevel(d.level, d.muted, (c) => setMixDevice(d.id, c));
  return (
    <Line
      id={d.id}
      v={v}
      name={d.name}
      face={
        <button
          className="island-icon-btn island-icon-sm island-icon-btn-bg"
          title={v.muted ? t("Unmute") : t("Mute")}
          aria-label={v.muted ? t("Unmute") : t("Mute")}
          onClick={v.mute}
        >
          {icon(v.muted)}
        </button>
      }
      more={more}
      open={open}
      onMore={onMore}
      moreLabel={t("Change device")}
    />
  );
}

function Program({ a, sent, more, open, onMore }: {
  a: MixApp;
  /** the output it was sent to, when not the default one */
  sent?: string;
  more: boolean;
  open: boolean;
  onMore: () => void;
}) {
  const t = useT();
  const v = useLevel(a.level, a.muted, (c) => setMixApp(a.id, c));
  const name = a.kind === "system" ? t("System sounds") : a.kind === "own" ? t("Widgeto radio") : a.name;
  return (
    <Line
      id={a.id}
      v={v}
      name={name}
      note={sent}
      dim={!a.active}
      face={
        <button
          className={`island-mix-face ${v.muted ? "is-muted" : ""}`}
          title={v.muted ? t("Unmute") : t("Mute")}
          aria-label={v.muted ? t("Unmute") : t("Mute")}
          onClick={v.mute}
        >
          <AppIcon a={a} />
          {v.muted && <VolumeX size={13} className="absolute" />}
        </button>
      }
      more={more}
      open={open}
      onMore={onMore}
      moreLabel={t("Choose an output")}
    />
  );
}

function Line({ id, v, name, note, dim, face, more, open, onMore, moreLabel }: {
  id: string;
  v: Vol;
  name: string;
  note?: string;
  dim?: boolean;
  face: ReactNode;
  more: boolean;
  open: boolean;
  onMore: () => void;
  moreLabel: string;
}) {
  const t = useT();
  return (
    <div className="flex items-center gap-2.5 py-1">
      {face}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span dir="auto" className={`min-w-0 flex-1 truncate text-start text-[11.5px] font-semibold ${dim ? "text-white/60" : "text-white"}`}>
            {name}
            {note && <span className="text-white/35"> · {note}</span>}
          </span>
          <span className="text-[10.5px] font-semibold tabular-nums text-white/45">
            {v.muted ? t("Off") : digits(Math.round(v.level * 100))}
          </span>
        </div>
        <Slider
          label={name}
          value={v.muted ? 0 : v.level}
          colour={v.muted ? "rgba(255,255,255,.3)" : "#fff"}
          onChange={v.set}
        />
        <Meter id={id} />
      </div>
      {more ? (
        <button
          className="island-icon-btn island-icon-xs"
          title={moreLabel}
          aria-label={moreLabel}
          aria-expanded={open}
          onClick={onMore}
        >
          <ChevronDown size={13} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      ) : (
        <span className="w-6" />
      )}
    </div>
  );
}

/** The list opens in place: a menu hanging off the island would count as leaving it. */
function Choose({ label, items, onPick }: {
  label: string;
  items: { id: string; name: string; on: boolean }[];
  onPick: (id: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="mb-1 ms-[38px] me-8 overflow-hidden rounded-xl bg-white/6">
      {items.map((x) => (
        <button
          key={x.id}
          role="radio"
          aria-checked={x.on}
          className="flex w-full items-center gap-2 px-2.5 py-1.5 text-[11px] font-medium text-white/75 hover:bg-white/8 hover:text-white"
          onClick={() => onPick(x.id)}
        >
          <span dir="auto" className="min-w-0 flex-1 truncate text-start">{x.name}</span>
          {x.on && <Check size={12} className="shrink-0 text-[var(--accent)]" />}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- icons */

const icons = new Map<string, Promise<string | null>>();
const iconOf = (path: string) => {
  let p = icons.get(path);
  if (!p) icons.set(path, (p = launchIcon(path).catch(() => null)));
  return p;
};

function AppIcon({ a }: { a: MixApp }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (a.kind !== "app" || !a.path || !isTauri()) return;
    let alive = true;
    void iconOf(a.path).then((s) => alive && setSrc(s));
    return () => {
      alive = false;
    };
  }, [a.kind, a.path]);
  if (src) return <img src={src} alt="" draggable={false} className="size-5 object-contain" />;
  const I = a.kind === "system" ? Bell : a.kind === "own" ? Radio : a.path ? AppWindow : Volume2;
  return <I size={15} />;
}
