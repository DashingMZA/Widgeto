import { useEffect, useState, type ComponentType } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Camera, Cpu, Keyboard, Pipette, SlidersHorizontal, Sparkles, Video } from "lucide-react";
import clsx from "clsx";
import { Reveal, SectionHead } from "../components/Reveal";
import { Keys } from "../components/Kbd";
import { Live } from "../lib/live";
import { ShotDemo } from "../tools/ShotDemo";
import { RecordDemo } from "../tools/RecordDemo";
import { ColourDemo } from "../tools/ColourDemo";
import { MixerDemo } from "../tools/MixerDemo";
import { MachineDemo } from "../tools/MachineDemo";
import { AskDemo } from "../tools/AskDemo";
import { useT } from "../lib/i18n";

interface Tool {
  id: "shot" | "rec" | "colour" | "mixer" | "ai" | "machine";
  icon: typeof Camera;
  hue: string;
  keys?: string[];
  /** does this key event press the tool's shortcut? */
  hit?: (e: KeyboardEvent) => boolean;
  Demo: ComponentType;
}

const ctrlAlt = (k: string) => (e: KeyboardEvent) => e.ctrlKey && e.altKey && !e.shiftKey && e.key.toLowerCase() === k;

const TOOLS: Tool[] = [
  {
    id: "shot",
    icon: Camera,
    hue: "#ff4dd8",
    keys: ["Ctrl", "Alt", "S"],
    hit: ctrlAlt("s"),
    Demo: ShotDemo,
  },
  {
    id: "rec",
    icon: Video,
    hue: "#f87171",
    keys: ["Ctrl", "Alt", "R"],
    hit: ctrlAlt("r"),
    Demo: RecordDemo,
  },
  {
    id: "colour",
    icon: Pipette,
    hue: "#facc15",
    keys: ["Ctrl", "Alt", "C"],
    hit: ctrlAlt("c"),
    Demo: ColourDemo,
  },
  {
    id: "mixer",
    icon: SlidersHorizontal,
    hue: "#4ade80",
    keys: ["Ctrl", "Alt", "M"],
    hit: ctrlAlt("m"),
    Demo: MixerDemo,
  },
  {
    id: "ai",
    icon: Sparkles,
    hue: "#a08bff",
    keys: ["Ctrl", "Shift", "Space"],
    hit: (e) => e.ctrlKey && e.shiftKey && e.code === "Space",
    Demo: AskDemo,
  },
  {
    id: "machine",
    icon: Cpu,
    hue: "#60a5fa",
    Demo: MachineDemo,
  },
];

export function ToolsSection() {
  const [at, setAt] = useState(0);
  const [pressed, setPressed] = useState(false);
  const { t } = useT();
  const tool = TOOLS[at];
  const { Demo } = tool;

  // the real shortcuts work here too
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const i = TOOLS.findIndex((t) => t.hit?.(e));
      if (i < 0) return;
      e.preventDefault();
      setAt(i);
      setPressed(true);
      document.getElementById("tools")?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  return (
    <section id="tools" className="relative pt-16 pb-20 sm:pt-20 sm:pb-28">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead dark n="03" label={t.tools.label} title={<>{t.tools.a} <span className="serif text-[#c9bcff]">{t.tools.b}</span></>}>
          {t.tools.text}
        </SectionHead>

        <Reveal delay={0.05} className="mt-12 grid gap-4 lg:grid-cols-[300px_1fr]">
          <div role="tablist" aria-label={t.tools.label} className="-mx-5 flex gap-1.5 overflow-x-auto px-5 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
            {TOOLS.map((tl, i) => {
              const on = i === at;
              const Icon = tl.icon;
              return (
                <button
                  key={tl.id}
                  role="tab"
                  aria-selected={on}
                  aria-controls="tool-panel"
                  onClick={(e) => {
                    setAt(i);
                    e.currentTarget.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
                  }}
                  className={clsx(
                    "flex shrink-0 items-center gap-3 rounded-2xl px-3.5 py-2.5 text-start transition-colors lg:py-3",
                    on ? "bg-white/[0.08] ring-1 ring-white/[0.12]" : "hover:bg-white/[0.04]",
                  )}
                >
                  <span
                    className="grid size-8 shrink-0 place-items-center rounded-xl transition-colors"
                    style={{ background: on ? `${tl.hue}26` : "rgba(255,255,255,0.05)", color: on ? tl.hue : "rgba(255,255,255,0.55)" }}
                  >
                    <Icon size={16} />
                  </span>
                  <span className={clsx("text-[14.5px] font-semibold whitespace-nowrap", on ? "text-white" : "text-white/60")}>{t.tools.items[tl.id][0]}</span>
                  <span className="ms-auto hidden lg:inline-flex">
                    {tl.keys ? <span dir="ltr"><Keys keys={tl.keys} small /></span> : <span className="text-[11.5px] text-white/35">{t.tools.inManager}</span>}
                  </span>
                </button>
              );
            })}

            <p className="mt-auto hidden items-center gap-2 px-3.5 pt-4 text-[12.5px] text-white/40 lg:flex">
              <Keyboard size={14} />
              {pressed ? t.tools.pressed : t.tools.press}
            </p>
          </div>

          <div>
            <div id="tool-panel" dir="ltr" role="tabpanel" aria-label={t.tools.items[tool.id][0]} className="relative overflow-hidden rounded-[28px] bg-ink-900 p-4 ring-1 ring-white/[0.08] sm:min-h-[460px] sm:p-6">
              <Live className="h-full" margin="100px">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={tool.id}
                    className="h-full"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                  >
                    <Demo />
                  </motion.div>
                </AnimatePresence>
              </Live>
            </div>
            <div className="mt-4 flex flex-col gap-3 px-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[14.5px] text-white/60">{t.tools.items[tool.id][1]}</p>
              {tool.keys && (
                <span dir="ltr" className="lg:hidden">
                  <Keys keys={tool.keys} small />
                </span>
              )}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
