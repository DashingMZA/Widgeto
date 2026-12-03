import { useState, type ComponentType } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Camera, Check, Cpu, Pipette, SlidersHorizontal, Video } from "lucide-react";
import clsx from "clsx";
import { Reveal, SectionHead } from "../components/Reveal";
import { Keys } from "../components/Kbd";
import { Live } from "../lib/live";
import { ShotDemo } from "../tools/ShotDemo";
import { RecordDemo } from "../tools/RecordDemo";
import { ColourDemo } from "../tools/ColourDemo";
import { MixerDemo } from "../tools/MixerDemo";
import { MachineDemo } from "../tools/MachineDemo";

interface Tool {
  id: string;
  name: string;
  icon: typeof Camera;
  hue: string;
  title: string;
  text: string;
  points: string[];
  keys?: string[][];
  Demo: ComponentType;
}

const TOOLS: Tool[] = [
  {
    id: "shot",
    name: "Screenshots",
    icon: Camera,
    hue: "#ff4dd8",
    title: "Take it, then mark it up",
    text: "Drag over an area, click a window, or press Enter for the whole screen. It is copied and saved at once, and a pop-out offers to edit it.",
    points: [
      "Crop, pen, arrow, box, text, highlight and blur",
      "Undo and redo, then copy or save",
      "Copy the text out of any screenshot",
      "A 3 or 5 second delay, for menus that close",
    ],
    keys: [["Ctrl", "Alt", "S"]],
    Demo: ShotDemo,
  },
  {
    id: "rec",
    name: "Recording",
    icon: Video,
    hue: "#f87171",
    title: "Record the screen, or just your voice",
    text: "A whole screen, a window or an area, with the PC’s sound and your microphone. The island counts the time while you work.",
    points: [
      "30 or 60 fps MP4, on the graphics card",
      "Voice as small M4A or untouched WAV",
      "Pause and carry on, with a countdown first",
      "Quitting or an update still keeps the file",
    ],
    keys: [["Ctrl", "Alt", "R"], ["Ctrl", "Alt", "V"]],
    Demo: RecordDemo,
  },
  {
    id: "colour",
    name: "Colours",
    icon: Pipette,
    hue: "#facc15",
    title: "Pick a colour, get a palette",
    text: "A loupe shows every pixel under the pointer. Click to copy it, and see it as HEX, RGB, HSL or OKLCH with palettes built around it.",
    points: [
      "Complementary, analogous, triadic and shades",
      "Mixes that look even to the eye",
      "Your last picks, and palettes you keep",
      "Copy a palette as a list, CSS or JSON",
    ],
    keys: [["Ctrl", "Alt", "C"]],
    Demo: ColourDemo,
  },
  {
    id: "mixer",
    name: "Mixer",
    icon: SlidersHorizontal,
    hue: "#4ade80",
    title: "Every app’s volume, in one place",
    text: "Turn each app up or down, see what is playing, and switch speakers or headphones without opening Windows settings.",
    points: [
      "A level and a mute for each app",
      "Choose the default output and input",
      "Send one app to other speakers",
      "Mute every microphone at once",
    ],
    keys: [["Ctrl", "Alt", "M"]],
    Demo: MixerDemo,
  },
  {
    id: "machine",
    name: "System info",
    icon: Cpu,
    hue: "#60a5fa",
    title: "Everything about your PC",
    text: "Processor, memory, graphics, disks, network and Windows, with live graphs and the programs using the most. Search it, or copy it for a support thread.",
    points: [
      "Per-core load, memory, graphics and disk speed",
      "Memory sticks, drives, displays and drivers",
      "A report that leaves out IP and MAC addresses",
      "Reads nothing while the page is closed",
    ],
    Demo: MachineDemo,
  },
];

export function ToolsSection() {
  const [at, setAt] = useState(0);
  const tool = TOOLS[at];
  const { Demo } = tool;

  return (
    <section id="tools" className="relative py-28 sm:py-36">
      <div className="pointer-events-none absolute top-1/3 left-0 h-[700px] w-[900px] -translate-x-1/3 bg-[radial-gradient(closest-side,rgba(124,92,255,0.1),transparent)] fx:hidden" />
      <div className="relative mx-auto max-w-6xl px-5">
        <SectionHead
          eyebrow={
            <>
              <span className="rounded-full bg-[#7c5cff]/25 px-2 py-0.5 text-[11px] text-[#c9bcff]">New</span> Tools
            </>
          }
          title={
            <>
              The everyday tools,
              <br />
              <span className="text-ink-400">one shortcut away.</span>
            </>
          }
        >
          Screenshots, recording, colours and sound sit in the island’s Capture and Mixer tabs, and System info has its
          own page in the manager. None of them runs until you use it.
        </SectionHead>

        <Reveal delay={0.05} className="mt-14 grid gap-4 lg:grid-cols-[320px_1fr]">
          {/* the list: a row of tabs on small screens, a column of cards on large ones */}
          <div role="tablist" aria-label="Tools" className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
            {TOOLS.map((t, i) => {
              const on = i === at;
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={on}
                  aria-label={t.name}
                  aria-controls="tool-panel"
                  onClick={(e) => {
                    setAt(i);
                    // keep the chosen tab in view in the scrolling row on small screens
                    e.currentTarget.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
                  }}
                  className={clsx(
                    "group relative shrink-0 rounded-2xl text-left transition-colors lg:w-full",
                    on ? "bg-white/[0.06] ring-1 ring-white/[0.12]" : "ring-1 ring-transparent hover:bg-white/[0.03]",
                  )}
                >
                  <span className="flex items-center gap-3 px-3.5 py-2.5 lg:px-4 lg:py-3.5">
                    <span
                      className="grid size-8 shrink-0 place-items-center rounded-xl transition-colors"
                      style={{ background: on ? `${t.hue}26` : "rgba(255,255,255,0.05)", color: on ? t.hue : "var(--color-ink-300)" }}
                    >
                      <Icon size={16} />
                    </span>
                    <span className={clsx("text-[14.5px] font-semibold whitespace-nowrap", on ? "text-white" : "text-ink-300 group-hover:text-ink-100")}>
                      {t.name}
                    </span>
                    {t.keys && (
                      <span className="ml-auto hidden lg:inline-flex">
                        <Keys keys={t.keys[0]} small />
                      </span>
                    )}
                  </span>
                  {/* the chosen one opens up on large screens */}
                  <AnimatePresence initial={false}>
                    {on && (
                      <motion.span
                        className="hidden overflow-hidden lg:block"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      >
                        <Detail tool={t} />
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>
              );
            })}
          </div>

          <div id="tool-panel" role="tabpanel" aria-label={tool.name} className="card relative overflow-hidden p-4 sm:min-h-[480px] sm:p-6">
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

          {/* on small screens the words go under the demo */}
          <div className="card p-5 lg:hidden">
            <Detail tool={tool} />
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Detail({ tool }: { tool: Tool }) {
  return (
    <span className="block px-0 pb-0 lg:px-4 lg:pb-4">
      <span className="block text-[15px] font-semibold text-white">{tool.title}</span>
      <span className="mt-1.5 block text-[13.5px] leading-relaxed text-ink-300">{tool.text}</span>
      <span className="mt-3 block space-y-1.5">
        {tool.points.map((p) => (
          <span key={p} className="flex gap-2 text-[13px] text-ink-200">
            <Check size={14} className="mt-0.5 shrink-0" style={{ color: tool.hue }} />
            {p}
          </span>
        ))}
      </span>
      {tool.keys && tool.keys.length > 1 && (
        <span className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-ink-400">
          {tool.keys.map((k, i) => (
            <span key={i} className="inline-flex items-center gap-1.5">
              <Keys keys={k} small /> {i === 0 ? "screen" : "voice"}
            </span>
          ))}
        </span>
      )}
      {tool.keys && tool.keys.length === 1 && (
        <span className="mt-3 flex items-center gap-2 text-[12px] text-ink-400 lg:hidden">
          <Keys keys={tool.keys[0]} small />
        </span>
      )}
    </span>
  );
}
