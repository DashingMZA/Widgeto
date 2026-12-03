import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { ArrowRight, Download, Hand, MousePointer2 } from "lucide-react";
import { DesktopMock } from "../components/DesktopMock";
import { GithubMark } from "../components/GithubMark";
import { RELEASES, REPO } from "../lib/links";
import { scrollToId } from "../lib/scroll";

const ease = [0.16, 1, 0.3, 1] as const;

export function Hero() {
  const mock = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: mock, offset: ["start end", "start 0.25"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [22, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.9, 1]);
  const glow = useTransform(scrollYProgress, [0, 1], [0.35, 0.8]);

  return (
    <section id="top" className="relative overflow-hidden pt-28 pb-20 sm:pt-44 sm:pb-24">
      {/* backdrop */}
      <div className="grid-bg pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_50%_20%,black_20%,transparent_70%)]" />
      <div className="pointer-events-none absolute top-[-360px] left-1/2 h-[900px] w-[1400px] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(107,77,255,0.28),rgba(107,77,255,0.1)_55%,transparent)] fx:hidden" />
      <div className="glow absolute top-[-280px] left-1/2 hidden h-[640px] w-[1100px] -translate-x-1/2 rounded-full bg-[#6b4dff] opacity-25 blur-[140px] fx:block" />

      <div className="relative mx-auto max-w-6xl px-5 text-center">
        <motion.a
          href="#tools"
          onClick={(e) => {
            e.preventDefault();
            scrollToId("tools");
          }}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease }}
          className="eyebrow group hover:bg-white/8"
        >
          <span className="rounded-full bg-[#7c5cff]/25 px-2 py-0.5 text-[11px] text-[#c9bcff]">New</span>
          Screenshots, recording, colours and a mixer
          <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
        </motion.a>

        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.08, ease }}
          className="h-display mx-auto mt-7 max-w-4xl text-[44px] min-[400px]:text-[52px] sm:text-[84px] lg:text-[100px]"
        >
          Your desktop,
          <br />
          <span className="text-gradient">more alive.</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.2, ease }}
          className="mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed text-ink-300 sm:mt-7 sm:text-[20px]"
        >
          Real widgets that live <em className="text-ink-100 not-italic">on</em> your desktop, not inside an app
          window. A Dynamic Island that grows into whatever is going on. And the everyday tools, one shortcut away.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.3, ease }}
          className="mt-10 flex flex-wrap items-center justify-center gap-3"
        >
          <a href={RELEASES} target="_blank" rel="noreferrer" className="btn btn-primary h-12 px-6 text-[15px]">
            <Download size={17} />
            Download for Windows
          </a>
          <a href={REPO} target="_blank" rel="noreferrer" className="btn btn-ghost h-12 px-6 text-[15px]">
            <GithubMark size={17} />
            Star on GitHub
          </a>
        </motion.div>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1, delay: 0.5 }}
          className="mt-4 text-[13px] text-ink-400"
        >
          Free and open source · MIT licensed · Built for Windows
        </motion.p>
      </div>

      <div className="relative mx-auto mt-14 max-w-[1200px] px-4 [perspective:1600px] sm:mt-20">
        <motion.div
          ref={mock}
          style={{ rotateX, scale, transformOrigin: "50% 0%" }}
          initial={{ opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.2, delay: 0.35, ease }}
          className="relative will-change-transform"
        >
          <motion.div style={{ opacity: glow }} className="pointer-events-none absolute inset-0">
            {/* fades out inside its own box, so no edge shows */}
            <div className="absolute -inset-x-16 -top-40 bottom-1/4 bg-[radial-gradient(closest-side,rgba(124,92,255,0.42),rgba(255,77,216,0.12)_65%,transparent)] fx:hidden" />
            <div className="glow absolute -inset-x-10 -top-10 bottom-0 hidden rounded-[60px] bg-gradient-to-b from-[#7c5cff]/50 via-[#ff4dd8]/20 to-transparent blur-3xl fx:block" />
          </motion.div>
          <DesktopMock />
        </motion.div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] text-ink-400">
          <span className="flex items-center gap-1.5 pointer-coarse:hidden">
            <Hand size={14} /> Drag the widgets — they dock at the edges
          </span>
          <span className="flex items-center gap-1.5 pointer-coarse:hidden">
            <MousePointer2 size={14} /> Hover the island, or scroll on it
          </span>
          <span className="hidden items-center gap-1.5 pointer-coarse:flex">
            <Hand size={14} /> Tap the island to open it, or pat the pet
          </span>
        </div>
      </div>
    </section>
  );
}
