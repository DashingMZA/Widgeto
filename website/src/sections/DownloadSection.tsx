import { Download, Heart } from "lucide-react";
import { motion } from "motion/react";
import { Reveal } from "../components/Reveal";
import { LogoMark } from "../components/Logo";
import { GithubMark } from "../components/GithubMark";
import { Widget } from "../widgets";
import { DONATE, RELEASES, REPO } from "../lib/links";
import { useT } from "../lib/i18n";
import { useGithub, VERSION } from "../lib/github";

export function DownloadSection() {
  const { t, ver } = useT();
  const gh = useGithub();
  return (
    <section id="download" className="relative px-3 pb-3 sm:px-4 sm:pb-4">
      <div className="dark-band relative overflow-hidden rounded-[36px] px-6 pt-16 pb-14 text-center sm:rounded-[44px] sm:pt-20 sm:pb-16">
        <div className="pointer-events-none absolute -top-60 left-1/2 size-[900px] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(124,92,255,0.35),rgba(255,77,216,0.1)_55%,transparent)]" />

        <div dir="ltr" className="pointer-events-none absolute top-24 left-[6%] hidden -rotate-6 lg:block">
          <Widget kind="clock" size={140} />
        </div>
        <div dir="ltr" className="pointer-events-none absolute right-[6%] bottom-24 hidden rotate-6 lg:block">
          <Widget kind="pet" size={150} />
        </div>

        <div className="relative mx-auto flex max-w-2xl flex-col items-center">
          {/* the same toast the island shows when an update is ready */}
          <motion.div
            initial={{ width: 160, opacity: 0 }}
            whileInView={{ width: 300, opacity: 1 }}
            viewport={{ once: true }}
            transition={{ width: { type: "spring", stiffness: 290, damping: 22, delay: 0.15 }, opacity: { duration: 0.3 } }}
            className="island-shape flex h-[58px] items-center gap-3 overflow-hidden rounded-full px-2.5 whitespace-nowrap"
          >
            <LogoMark size={38} />
            <span className="text-start leading-tight">
              <span className="block text-[13.5px] font-semibold">Widgeto {ver(gh?.version ?? VERSION)}</span>
              <span className="block text-[12px] text-white/50">{t.download.ready}</span>
            </span>
            <span className="ms-auto grid size-9 shrink-0 place-items-center rounded-full bg-white text-black">
              <Download size={16} />
            </span>
          </motion.div>

          <Reveal>
            <h2 className="h-display mt-10 text-[46px] sm:text-[80px]">
              {t.download.a} <span className="serif text-[#ff8fe6]">{t.download.b}</span>
            </h2>
            <p className="mt-5 text-[16px] text-white/60 sm:text-[17px]">{t.download.text}</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <a href={RELEASES} target="_blank" rel="noreferrer" className="btn h-12 bg-white px-6 text-[15px] text-black hover:bg-white/90">
                <Download size={17} />
                {t.nav.downloadWin}
              </a>
              <a href={REPO} target="_blank" rel="noreferrer" className="btn h-12 px-6 text-[15px] text-white ring-1 ring-white/20 hover:bg-white/[0.08]">
                <GithubMark size={17} />
                {t.download.source}
              </a>
            </div>
            <p className="mt-5 text-[13px] text-white/40">
              {t.download.meta} ·{" "}
              <a href={DONATE} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#ff8fe6] hover:text-white">
                <Heart size={12} className="fill-current" /> {t.download.donate}
              </a>
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
