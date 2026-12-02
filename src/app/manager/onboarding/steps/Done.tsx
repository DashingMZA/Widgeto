import { forwardRef } from "react";
import { motion } from "motion/react";
import { WIDGETS } from "@/app/manager/widgets/catalogue";
import { IslandMock } from "@/app/manager/preview/IslandMock";
import { IdleFace } from "@/app/manager/preview/IslandPreview";
import { Tile } from "../parts";
import { presetOf, type Draft } from "../draft";
import { useT } from "@/app/manager/i18n";

const TIPS = [
  ["Drag", "any widget to move it. Let go near an edge to dock it."],
  ["Ctrl+,", "opens settings from the manager."],
  ["Close", "keeps Widgeto running in the tray."],
] as const;

export const Done = forwardRef<HTMLHeadingElement, { draft: Draft; still: boolean }>(
  function Done({ draft, still }, ref) {
    const t = useT();
    const picked = WIDGETS.filter((w) => draft.picked.has(w.kind));
    const preset = presetOf(draft.picked);

    return (
      <>
        <h2 ref={ref} tabIndex={-1} className="heading text-[20px] leading-tight outline-none">
          {t("You’re all set")}
        </h2>
        <p className="mt-1 text-[12.5px] text-ink-400">
          {preset && preset.id !== "all"
            ? picked.length === 1
              ? t("This widget is going on your desktop, from the {set} set.", { set: t(preset.name) })
              : t("These {n} widgets are going on your desktop, from the {set} set.", { n: picked.length, set: t(preset.name) })
            : picked.length === 1
              ? t("This widget is going on your desktop.")
              : t("These {n} widgets are going on your desktop.", { n: picked.length })}
        </p>

        <div className="stage mt-4 pt-14 pb-5" dir="ltr" aria-hidden>
          {draft.island && (
            <IslandMock
              shape={draft.islandStyle}
              scale={0.8}
              className="-translate-x-1/2"
              style={{ top: draft.islandStyle === "notch" ? 0 : 10, left: "50%" }}
            >
              <IdleFace show="weather" h24={draft.clock24h} unit={draft.temperatureUnit} />
            </IslandMock>
          )}
          <div className="flex flex-wrap justify-center gap-2 px-4">
            {picked.map((def, i) => (
              <motion.div
                key={def.kind}
                initial={still ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.06 + i * 0.03, duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              >
                <Tile kind={def.kind} size={68} clock24h={draft.clock24h} unit={draft.temperatureUnit} />
              </motion.div>
            ))}
          </div>
        </div>

        <ul className="mt-4 space-y-2">
          {TIPS.map(([k, v]) => (
            <li key={k} className="flex items-center gap-3">
              <kbd className="kbd min-w-14">{k === "Ctrl+," ? <bdi dir="ltr">{k}</bdi> : t(k)}</kbd>
              <span className="text-[12px] text-ink-400">{t(v)}</span>
            </li>
          ))}
        </ul>
      </>
    );
  },
);
