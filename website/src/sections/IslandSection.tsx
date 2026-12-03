import type { ReactNode } from "react";
import { Camera, ClipboardCheck, Clock, MicOff, Music2, Timer, Volume2, Zap } from "lucide-react";
import clsx from "clsx";
import { Reveal, SectionHead } from "../components/Reveal";
import { Island, useIsland, type ToastKind } from "../components/Island";
import { Wallpaper } from "../components/DesktopMock";
import { useT } from "../lib/i18n";

function Chip({ onClick, active, children }: { onClick: () => void; active?: boolean; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        "flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-all active:scale-95",
        active ? "bg-white text-black" : "bg-white/[0.06] text-white/75 ring-1 ring-white/10 hover:bg-white/[0.12] hover:text-white",
      )}
    >
      {children}
    </button>
  );
}

const POPS: { kind: "track" | "shot" | "copy" | "muted" | "charging"; icon: ReactNode }[] = [
  { kind: "track", icon: <Music2 size={14} /> },
  { kind: "shot", icon: <Camera size={14} /> },
  { kind: "copy", icon: <ClipboardCheck size={14} /> },
  { kind: "muted", icon: <MicOff size={14} /> },
  { kind: "charging", icon: <Zap size={14} /> },
];

export function IslandSection() {
  const api = useIsland({ base: "idle", focusRunning: true });
  const { s, set, toast, nudgeVolume } = api;
  const { t } = useT();

  return (
    <section id="island" className="relative pt-20 pb-16 sm:pt-28 sm:pb-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead dark n="02" label={t.island.label} title={<>{t.island.a} <span className="serif text-[#ff8fe6]">{t.island.b}</span></>}>
          {t.island.text}
        </SectionHead>

        <Reveal delay={0.05} className="mt-12 grid gap-4 lg:grid-cols-[1fr_280px]">
          <div dir="ltr" className="relative overflow-hidden rounded-[28px] ring-1 ring-white/10">
            <Wallpaper />
            <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/50 to-transparent" />
            <div className="relative flex h-[300px] justify-center pt-4 sm:h-[340px]">
              <div className="origin-top scale-[0.66] min-[400px]:scale-[0.72] sm:scale-100">
                <Island api={api} />
              </div>
            </div>
          </div>

          {/* a remote for the island */}
          <div className="flex flex-col gap-5 rounded-[28px] bg-white/[0.03] p-5 ring-1 ring-white/[0.07]">
            <div>
              <p className="text-[11.5px] font-semibold tracking-[0.14em] text-white/40 uppercase">{t.island.show}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Chip active={!s.toast && s.base === "idle"} onClick={() => set({ base: "idle", toast: null })}>
                  <Clock size={14} /> {t.island.chips.idle}
                </Chip>
                <Chip active={!s.toast && s.base === "media"} onClick={() => set({ base: "media", toast: null })}>
                  <Music2 size={14} /> {t.island.chips.music}
                </Chip>
                <Chip active={!s.toast && s.base === "timer"} onClick={() => set({ base: "timer", toast: null })}>
                  <Timer size={14} /> {t.island.chips.focus}
                </Chip>
                <Chip active={!s.toast && s.base === "rec"} onClick={() => set({ base: "rec", recFor: 0, toast: null })}>
                  <span className="size-2 rounded-full bg-[#ef4444]" /> {t.island.chips.rec}
                </Chip>
                <Chip onClick={() => nudgeVolume(10)}>
                  <Volume2 size={14} /> {t.island.chips.volume}
                </Chip>
              </div>
            </div>
            <div>
              <p className="text-[11.5px] font-semibold tracking-[0.14em] text-white/40 uppercase">{t.island.pop}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {POPS.map((p) => (
                  <Chip key={p.kind} active={s.toast === p.kind} onClick={() => toast(p.kind as ToastKind)}>
                    {p.icon} {t.island.pops[p.kind]}
                  </Chip>
                ))}
              </div>
            </div>
          </div>
        </Reveal>

        <Reveal className="mt-6 flex flex-wrap gap-2">
          <span className="me-1 self-center text-[13px] text-white/40">{t.island.also}</span>
          {t.island.more.map((t) => (
            <span key={t} className="rounded-full px-3 py-1 text-[13px] text-white/65 ring-1 ring-white/10">
              {t}
            </span>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
