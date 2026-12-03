import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Download, LayoutGrid, Moon, Pill, Sparkles, Star, Sun, Wrench } from "lucide-react";
import clsx from "clsx";
import { GithubMark } from "./GithubMark";
import { Logo, LogoMark } from "./Logo";
import { RELEASES, REPO } from "../lib/links";
import { scrollToId } from "../lib/scroll";
import { useNow } from "../lib/hooks";
import { CALM, GROW, SETTLE } from "../lib/spring";
import { Cover, Equalizer } from "../widgets/ui";
import { usePrefs } from "../lib/prefs";
import { useT } from "../lib/i18n";
import { useGithub, VERSION } from "../lib/github";
import { useInterval } from "../lib/live";

/**
 * The site's menu is a Dynamic Island: a black pill that changes with the
 * section on screen, and opens into the menu when hovered or tapped.
 */

type Section = "top" | "widgets" | "island" | "tools" | "more" | "download";
const SECTIONS: Section[] = ["top", "widgets", "island", "tools", "more", "download"];

const WIDTH: Record<Section, number> = { top: 224, widgets: 206, island: 236, tools: 214, more: 214, download: 236 };
const OPEN = { w: 400, h: 280 };
const H = 38;

const LINKS: { id: "widgets" | "island" | "tools" | "more"; icon: typeof Pill }[] = [
  { id: "widgets", icon: LayoutGrid },
  { id: "island", icon: Pill },
  { id: "tools", icon: Wrench },
  { id: "more", icon: Sparkles },
];

function useActiveSection() {
  const [active, setActive] = useState<Section>("top");
  useEffect(() => {
    const els = SECTIONS.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    // whichever section crosses a line just under the top of the screen
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id as Section);
      },
      { rootMargin: "-30% 0px -69% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return active;
}

/** Whether a dark panel of the page is under the top bar, so the corner links should turn white. */
function useDarkUnderneath() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const under = document.elementsFromPoint(window.innerWidth - 40, 31);
      setDark(under.some((el) => el.closest(".dark-band")));
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
    };
  }, []);
  return dark;
}

function useReducedMotion() {
  const [reduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  return reduced;
}

function Row({ left, label, right }: { left: ReactNode; label: ReactNode; right: ReactNode }) {
  return (
    <div className="flex h-full items-center gap-2.5 pr-4 pl-2.5 whitespace-nowrap">
      <span className="grid size-[22px] shrink-0 place-items-center">{left}</span>
      <span className="text-[13px] font-semibold tracking-tight">{label}</span>
      <span className="ms-auto flex items-center gap-1.5 text-[12px] text-white/55 tabular-nums">{right}</span>
    </div>
  );
}

function Closed({ section }: { section: Section }) {
  const now = useNow(1000);
  const { t, num, short, ver } = useT();
  const gh = useGithub();
  // the "recording" starts counting when the tools come into view
  const since = useRef(Date.now());
  useEffect(() => {
    if (section === "tools") since.current = Date.now();
  }, [section]);
  const secs = Math.max(0, Math.floor((now.getTime() - since.current) / 1000));
  // at the top, the island takes turns showing the time and the stars
  const [flip, setFlip] = useState(false);
  useInterval(() => setFlip((f) => !f), gh ? 4000 : null);
  const clock = num(now.getHours()).padStart(2, num(0)) + ":" + num(now.getMinutes()).padStart(2, num(0));

  switch (section) {
    case "top":
      return (
        <Row
          left={<LogoMark size={20} />}
          label="Widgeto"
          right={
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={flip && gh ? "stars" : "time"}
                className="flex items-center gap-1"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
              >
                {flip && gh ? (
                  <>
                    <Star size={12} className="fill-[#facc15] text-[#facc15]" /> {short(gh.stars)}
                    {gh.downloads > 0 && (
                      <>
                        <span className="mx-1 text-white/25">·</span>
                        <Download size={12} /> {short(gh.downloads)}
                      </>
                    )}
                  </>
                ) : (
                  clock
                )}
              </motion.span>
            </AnimatePresence>
          }
        />
      );
    case "widgets":
      return (
        <Row
          left={
            <span className="grid grid-cols-2 gap-[2px]">
              {["#fbfbfa", "#3a3b40", "#ff4dd8", "#fbfbfa"].map((c, i) => (
                <span key={i} className="size-[8px] rounded-[2.5px]" style={{ background: c }} />
              ))}
            </span>
          }
          label={t.nav.widgets}
          right={
            <>
              <span className="size-1.5 rounded-full bg-[#3ddc84]" /> {t.nav.live}
            </>
          }
        />
      );
    case "island":
      return <Row left={<Cover size={22} radius={6} />} label="Night Drive" right={<Equalizer bars={4} height={13} color="#ff4dd8" />} />;
    case "tools":
      return (
        <Row
          left={<span className="size-2.5 animate-pulse rounded-full bg-[#ef4444]" />}
          label={t.nav.recording}
          right={`${num(Math.floor(secs / 60)).padStart(2, num(0))}:${num(secs % 60).padStart(2, num(0))}`}
        />
      );
    case "more":
      return <Row left={<Sparkles size={15} className="text-[#c9bcff]" />} label={t.nav.small} right="" />;
    case "download":
      return (
        <Row
          left={<Download size={15} className="text-[#ff8fe6]" />}
          label={`Widgeto ${ver(gh?.version ?? VERSION)}`}
          right={t.nav.ready}
        />
      );
  }
}

/** The language and theme switches, as round buttons. */
export function PrefButtons({ onDark }: { onDark?: boolean }) {
  const { theme, setTheme, lang, setLang } = usePrefs();
  const { t } = useT();
  const cls = clsx(
    "grid h-9 min-w-9 place-items-center rounded-full px-2 text-[12.5px] font-semibold transition-colors",
    onDark ? "bg-white/[0.08] text-white/80 hover:bg-white/[0.14] hover:text-white" : "bg-chip text-coal ring-1 ring-line hover:text-[#ff4dd8]",
  );
  return (
    <>
      <button className={cls} onClick={() => setLang(lang === "fa" ? "en" : "fa")} aria-label={t.nav.otherLangLabel} lang={lang === "fa" ? "en" : "fa"}>
        {t.nav.otherLang}
      </button>
      <button
        className={cls}
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        aria-label={theme === "dark" ? t.nav.toLight : t.nav.toDark}
        title={theme === "dark" ? t.nav.toLight : t.nav.toDark}
      >
        {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
      </button>
    </>
  );
}

function Opened({ go }: { go: (id: Section) => void }) {
  const now = useNow(1000);
  const { t, num } = useT();
  return (
    <div className="flex h-full flex-col p-3">
      <div className="flex items-center gap-2 px-1.5 pt-0.5">
        <LogoMark size={20} />
        <span className="text-[13px] font-semibold">Widgeto</span>
        <span className="ms-auto text-[12px] text-white/50 tabular-nums">
          {num(now.getHours()).padStart(2, num(0))}:{num(now.getMinutes()).padStart(2, num(0))}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-1.5">
        {LINKS.map(({ id, icon: Icon }) => (
          <a
            key={id}
            href={`#${id}`}
            onClick={(e) => {
              e.preventDefault();
              go(id);
            }}
            className="group rounded-2xl bg-white/[0.06] px-3 py-2.5 transition-colors hover:bg-white/[0.12]"
          >
            <span className="flex items-center gap-2 text-[13px] font-semibold">
              <Icon size={14} className="text-white/60 group-hover:text-[#ff8fe6]" /> {t.nav.links[id][0]}
            </span>
            <span className="mt-0.5 block text-[11.5px] text-white/45">{t.nav.links[id][1]}</span>
          </a>
        ))}
      </div>
      <div className="mt-3 flex justify-end gap-1.5 px-0.5">
        <PrefButtons onDark />
      </div>
      <div className="mt-auto flex gap-1.5">
        <a href={RELEASES} target="_blank" rel="noreferrer" className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-white text-[13px] font-semibold text-black transition-transform active:scale-[0.98]">
          <Download size={15} /> {t.nav.downloadWin}
        </a>
        <a href={REPO} target="_blank" rel="noreferrer" aria-label={t.nav.github} className="grid size-10 place-items-center rounded-full bg-white/[0.08] hover:bg-white/[0.14]">
          <GithubMark size={16} />
        </a>
      </div>
    </div>
  );
}

export function Nav() {
  const active = useActiveSection();
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const underDark = useDarkUnderneath();
  const { theme } = usePrefs();
  const { t } = useT();
  const dark = underDark || theme === "dark";

  // a tap outside, or Escape, closes it
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!host.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  // on a phone the open menu fits the screen, less a margin
  const [vw, setVw] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setVw(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const openW = Math.min(OPEN.w, vw - 24);

  const spring = reduced ? CALM : open ? GROW : SETTLE;
  const w = open ? openW : WIDTH[active];
  const h = open ? OPEN.h : H;

  const go = (id: Section) => {
    setOpen(false);
    scrollToId(id);
  };

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50">
      <div
        className={clsx(
          "mx-auto flex h-[62px] max-w-[1400px] items-center justify-between px-4 transition-colors duration-500 sm:px-6",
          dark ? "text-white" : "text-coal",
        )}
      >
        <a href="#top" onClick={(e) => { e.preventDefault(); go("top"); }} aria-label={t.nav.home} className="pointer-events-auto">
          <span className="hidden md:inline"><Logo /></span>
          <span className="md:hidden"><LogoMark size={30} /></span>
        </a>
        <div className="pointer-events-auto flex items-center gap-2">
          <span className="hidden gap-2 lg:flex">
            <PrefButtons onDark={dark} />
          </span>
          <a
            href={REPO}
            target="_blank"
            rel="noreferrer"
            aria-label={t.nav.github}
            className={clsx("btn hidden h-9 px-3 text-[13px] md:inline-flex", dark ? "text-white/75 hover:text-white" : "text-mute hover:text-coal")}
          >
            <GithubMark size={16} /> GitHub
          </a>
          <a
            href={RELEASES}
            target="_blank"
            rel="noreferrer"
            aria-label={t.nav.download}
            className={clsx("btn h-9 px-3 text-[13px] md:px-4", dark ? "bg-white text-black hover:bg-white/90" : "btn-ink")}
          >
            <Download size={15} />
            <span className="hidden md:inline">{t.nav.download}</span>
          </a>
        </div>
      </div>

      {/* the island */}
      <div ref={host} className="pointer-events-auto absolute top-3 left-1/2 -translate-x-1/2" onPointerLeave={(e) => e.pointerType !== "touch" && setOpen(false)}>
        <motion.nav
          aria-label={t.nav.sections}
          initial={{ y: -60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          onPointerEnter={(e) => {
            // a mouse opens it on hover; a finger opens it with a tap
            if (e.pointerType === "mouse") setOpen(true);
          }}
          onClick={() => !open && setOpen(true)}
          className="island-shape relative cursor-pointer"
          style={{
            width: w,
            height: h,
            borderRadius: open ? 30 : H / 2,
            transition: `width ${spring.ms}ms ${spring.easing}, height ${spring.ms}ms ${spring.easing}, border-radius ${spring.ms}ms ${spring.easing}`,
          }}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={open ? "open" : active}
              className="absolute inset-x-0 top-0"
              style={{ height: open ? OPEN.h : H, width: open ? openW : WIDTH[active] }}
              initial={{ opacity: 0, filter: "blur(4px)", scale: 0.96 }}
              animate={{ opacity: 1, filter: "blur(0px)", scale: 1 }}
              exit={{ opacity: 0, filter: "blur(4px)", scale: 0.96 }}
              transition={{ duration: 0.2 }}
            >
              {open ? <Opened go={go} /> : <Closed section={active} />}
            </motion.div>
          </AnimatePresence>
        </motion.nav>
      </div>
    </header>
  );
}
