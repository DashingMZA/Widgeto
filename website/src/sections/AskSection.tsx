import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { HardDrive, KeyRound, Lock, Sparkles, SquareTerminal } from "lucide-react";
import clsx from "clsx";
import { Reveal, SectionHead } from "../components/Reveal";
import { Keys } from "../components/Kbd";
import { Live, useInterval } from "../lib/live";

const WAYS = [
  {
    id: "api",
    icon: KeyRound,
    title: "An API key",
    text: "Claude, OpenAI, or any service that speaks the OpenAI format. The key lives in Windows Credential Manager.",
    tag: "Claude API",
  },
  {
    id: "local",
    icon: HardDrive,
    title: "A model on your PC",
    text: "Ollama or LM Studio. Nothing leaves your machine, and no key is needed.",
    tag: "Ollama",
  },
  {
    id: "cli",
    icon: SquareTerminal,
    title: "An app you already use",
    text: "Claude Code or Codex, signed in with your own account. Widgeto never sees the login, and each question runs as a plain chat in an empty folder.",
    tag: "Claude Code",
  },
] as const;

const ANSWER =
  "Mitochondria turn the food you eat into ATP — the small, rechargeable battery every cell spends to move, build and think.";

function AskDemo({ tag }: { tag: string }) {
  const [n, setN] = useState(0);
  useInterval(() => setN((x) => (x >= ANSWER.length + 40 ? 0 : x + 1)), 38);
  const shown = ANSWER.slice(0, Math.min(n, ANSWER.length));
  return (
    <div className="island-shape w-full rounded-[32px] p-4 sm:p-5">
      <div className="flex items-center gap-2 text-[12px] text-white/50">
        <Sparkles size={13} className="text-[#c9bcff]" /> Ask
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={tag}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="rounded-full bg-[#7c5cff]/25 px-2 py-0.5 text-[11px] font-semibold text-[#c9bcff]"
          >
            {tag}
          </motion.span>
        </AnimatePresence>
        <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-[11px]">Ctrl + Shift + Space</span>
      </div>
      <div className="mt-4 ml-auto w-max max-w-[85%] rounded-2xl rounded-br-md bg-[#7c5cff] px-3.5 py-2 text-[13.5px]">
        What do mitochondria do? One line.
      </div>
      <div className="mt-2.5 min-h-[68px] max-w-[92%] rounded-2xl rounded-bl-md bg-white/[0.07] px-3.5 py-2.5 text-[13.5px] leading-relaxed text-white/90">
        {shown}
        {n < ANSWER.length && <span className="ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 animate-pulse bg-white" />}
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {["Summarise", "Fix grammar", "Translate", "Explain"].map((q) => (
          <span key={q} className="rounded-full bg-white/[0.06] px-2.5 py-1 text-[11.5px] text-white/65 ring-1 ring-white/10">
            {q}
          </span>
        ))}
      </div>
    </div>
  );
}

export function AskSection() {
  const [way, setWay] = useState(0);
  return (
    <section id="ai" className="relative py-28 sm:py-36">
      <div className="pointer-events-none absolute top-1/4 right-0 h-[700px] w-[900px] translate-x-1/3 bg-[radial-gradient(closest-side,rgba(255,77,216,0.08),transparent)] fx:hidden" />
      <div className="relative mx-auto grid max-w-6xl gap-12 px-5 lg:grid-cols-[1fr_1.05fr] lg:items-center">
        <div>
          <SectionHead
            eyebrow="Ask AI"
            title={
              <>
                Ask anything,
                <br />
                <span className="text-ink-400">without switching windows.</span>
              </>
            }
          >
            The island opens a chat that streams the answer, with highlighted code and room to drag it bigger. Connect it
            the way that suits you.
          </SectionHead>

          <Reveal delay={0.05} className="mt-8">
            <div role="radiogroup" aria-label="How Ask connects" className="space-y-2">
              {WAYS.map((w, i) => {
                const Icon = w.icon;
                const on = i === way;
                return (
                  <button
                    key={w.id}
                    role="radio"
                    aria-checked={on}
                    onClick={() => setWay(i)}
                    className={clsx(
                      "flex w-full items-start gap-3.5 rounded-2xl p-4 text-left transition-colors",
                      on ? "bg-white/[0.06] ring-1 ring-white/[0.12]" : "ring-1 ring-white/[0.05] hover:bg-white/[0.03]",
                    )}
                  >
                    <span className={clsx("grid size-9 shrink-0 place-items-center rounded-xl", on ? "bg-[#7c5cff]/25 text-[#c9bcff]" : "bg-white/[0.05] text-ink-300")}>
                      <Icon size={17} />
                    </span>
                    <span>
                      <span className={clsx("block text-[15px] font-semibold", on ? "text-white" : "text-ink-200")}>{w.title}</span>
                      <span className="mt-1 block text-[13.5px] leading-relaxed text-ink-400">{w.text}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Reveal>
        </div>

        <Reveal delay={0.1}>
          <Live margin="100px">
            <AskDemo tag={WAYS[way].tag} />
          </Live>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12.5px] text-ink-400">
            <span className="flex items-center gap-1.5">
              <Lock size={13} /> Requests run in the native core, never the web view
            </span>
            <span className="flex items-center gap-1.5">
              <Keys keys={["Ctrl", "Shift", "Space"]} small /> from anywhere
            </span>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
