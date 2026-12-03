import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Sparkles } from "lucide-react";
import { useInterval } from "../lib/live";

const ANSWER =
  "Mitochondria turn the food you eat into ATP — the small, rechargeable battery every cell spends to move, build and think.";

/** Who answers, cycled each time the reply starts over. */
const VIA = ["Claude API", "Ollama", "Claude Code", "OpenAI", "Codex", "LM Studio"];

/** The island's Ask chat, streaming a reply. */
export function AskDemo() {
  // one counter drives both: the typed length, and which service is answering this round
  const [tick, setTick] = useState(0);
  useInterval(() => setTick((t) => t + 1), 38);
  const round = ANSWER.length + 40;
  const n = tick % round;
  const via = Math.floor(tick / round) % VIA.length;
  const shown = ANSWER.slice(0, Math.min(n, ANSWER.length));

  return (
    <div className="flex h-full items-center justify-center py-6">
      <div className="island-shape w-full max-w-[520px] rounded-[32px] p-4 sm:p-5">
        <div className="flex items-center gap-2 text-[12px] text-white/50">
          <Sparkles size={13} className="text-[#c9bcff]" /> Ask
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={via}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="rounded-full bg-[#7c5cff]/25 px-2 py-0.5 text-[11px] font-semibold text-[#c9bcff]"
            >
              {VIA[via]}
            </motion.span>
          </AnimatePresence>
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
    </div>
  );
}
