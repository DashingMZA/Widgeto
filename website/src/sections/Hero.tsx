import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { Download, Hand, MousePointer2 } from "lucide-react";
import { DesktopMock } from "../components/DesktopMock";
import { GithubMark } from "../components/GithubMark";
import { RELEASES, REPO } from "../lib/links";
import { useT } from "../lib/i18n";

const ease = [0.16, 1, 0.3, 1] as const;

export function Hero() {
  const { t } = useT();
  const mock = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: mock, offset: ["start end", "start 0.2"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [18, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.92, 1]);

  return (
    <section id="top" className="relative overflow-hidden pt-28 pb-16 sm:pt-36 sm:pb-24">
      {/* a dotted desk mat, fading out toward the edges */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dot)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_70%_55%_at_50%_30%,black,transparent)]" />

      <div className="relative mx-auto max-w-6xl px-5 text-center">
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.1, ease }}
          className="inline-flex items-center gap-2 rounded-full bg-chip px-3 py-1 text-[12.5px] font-medium text-mute ring-1 ring-line"
        >
          <span className="size-1.5 rounded-full bg-[#3ddc84]" />
          {t.hero.badge}
        </motion.p>

        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.15, ease }}
          className="h-display mx-auto mt-7 text-[52px] min-[400px]:text-[60px] sm:text-[96px] lg:text-[124px]"
        >
          {t.hero.a}
          <br />
          <span className="serif px-2 text-[1.08em]">{t.hero.b}</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.25, ease }}
          className="mx-auto mt-6 max-w-md text-[17px] leading-relaxed text-mute sm:text-[19px]"
        >
          {t.hero.sub}
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.35, ease }}
          className="mt-9 flex flex-wrap items-center justify-center gap-3"
        >
          <a href={RELEASES} target="_blank" rel="noreferrer" className="btn btn-ink h-12 px-6 text-[15px]">
            <Download size={17} />
            {t.nav.downloadWin}
          </a>
          <a href={REPO} target="_blank" rel="noreferrer" className="btn btn-line h-12 px-6 text-[15px]">
            <GithubMark size={17} />
            {t.hero.star}
          </a>
        </motion.div>
      </div>

      <div className="relative mx-auto mt-14 max-w-[1240px] px-4 [perspective:1800px] sm:mt-20">
        <motion.div
          ref={mock}
          style={{ rotateX, scale, transformOrigin: "50% 0%" }}
          initial={{ opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.2, delay: 0.4, ease }}
          className="relative will-change-transform"
        >
          {/* a soft coloured shadow, as if the screen were lit */}
          <div className="pointer-events-none absolute inset-x-[8%] -bottom-10 top-[20%] rounded-[50%] bg-[radial-gradient(closest-side,rgba(124,92,255,0.35),rgba(255,77,216,0.15)_60%,transparent)] blur-2xl" />
          <div dir="ltr" className="relative rounded-[28px] bg-black p-1.5 ring-1 ring-white/10 shadow-[0_50px_100px_-40px_rgba(0,0,0,0.55)] sm:p-2">
            <DesktopMock />
          </div>
        </motion.div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] text-mute">
          <span className="flex items-center gap-1.5 pointer-coarse:hidden">
            <Hand size={14} /> {t.hero.drag}
          </span>
          <span className="flex items-center gap-1.5 pointer-coarse:hidden">
            <MousePointer2 size={14} /> {t.hero.hover}
          </span>
          <span className="hidden items-center gap-1.5 pointer-coarse:flex">
            <Hand size={14} /> {t.hero.tap}
          </span>
        </div>
      </div>
    </section>
  );
}
