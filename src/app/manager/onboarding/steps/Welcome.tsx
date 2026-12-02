import { forwardRef } from "react";
import { motion } from "motion/react";
import { ArrowRight, Clipboard, LayoutGrid, PanelTop } from "lucide-react";
import { IconTile } from "@/app/manager/ui";
import { IslandMock } from "@/app/manager/preview/IslandMock";
import { IdleFace } from "@/app/manager/preview/IslandPreview";
import type { WidgetKind } from "@/shared/types/widget";
import { Tile } from "../parts";
import { useT } from "@/app/manager/i18n";

/** A desktop in miniature: a tidy block of tiles under the island. */
const HERO: WidgetKind[] = ["clock", "weather", "calendar", "music", "system", "tasks", "markets", "pomodoro", "notes"];

const FEATURES = [
  { icon: LayoutGrid, tone: { hue: 255 }, title: "Thirteen widgets", text: "Clock, weather, tasks, music, markets and more." },
  { icon: PanelTop, tone: { hue: 295 }, title: "Dynamic Island", text: "Media, timers, the radio and quick answers up top." },
  { icon: Clipboard, tone: { hue: 148 }, title: "Quick capture", text: "One shortcut to jot a note from anywhere." },
] as const;

export const Welcome = forwardRef<
  HTMLHeadingElement,
  { onStart: () => void; onSkip: () => void; still: boolean; replay: boolean }
>(function Welcome({ onStart, onSkip, still, replay }, ref) {
  const t = useT();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_320px] items-center gap-9">
      <div>
        <h1 ref={ref} tabIndex={-1} className="heading text-[27px] leading-[1.15] outline-none">
          {t("Desktop widgets, always on your screen.")}
        </h1>
        <p className="mt-2.5 text-[13px] leading-relaxed text-ink-400">
          {t("Let’s set up your desktop. It takes under a minute, and you can change all of it later in Settings.")}
        </p>

        <ul className="mt-5 space-y-3">
          {FEATURES.map(({ icon, tone, title, text }) => (
            <li key={title} className="flex items-center gap-3">
              <IconTile icon={icon} tone={tone} size={32} />
              <div>
                <div className="text-[12.5px] font-medium text-ink-100">{t(title)}</div>
                <div className="text-[12px] text-ink-500">{t(text)}</div>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap items-center gap-1.5">
          <button className="btn btn-primary h-8.5 px-4 text-[12.5px]" onClick={onStart}>
            {t("Get started")} <ArrowRight size={14} className="rtl:-scale-x-100" />
          </button>
          <button className="btn btn-ghost h-8.5" onClick={onSkip}>
            {replay ? t("Close") : t("Skip setup and show me everything")}
          </button>
        </div>
      </div>

      <div className="stage h-96 rounded-xl" aria-hidden dir="ltr">
        <IslandMock shape="pill" scale={0.82} className="-translate-x-1/2" style={{ top: 14, left: "50%" }}>
          <IdleFace show="weather" h24 unit="C" />
        </IslandMock>
        <div className="absolute inset-x-0 top-16.5 grid grid-cols-[repeat(3,auto)] justify-center gap-2.5">
          {HERO.map((kind, i) => (
            <motion.div
              key={kind}
              initial={still ? false : { opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.08 + i * 0.04, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              <Tile kind={kind} size={92} />
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
});
