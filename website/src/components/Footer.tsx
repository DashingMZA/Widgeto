import { Heart } from "lucide-react";
import { Logo } from "./Logo";
import { DONATE, ISSUES, LICENSE, README, RELEASES, REPO } from "../lib/links";

const COLS = [
  { title: "Product", links: [["Download", RELEASES], ["Documentation", README], ["Report an issue", ISSUES]] },
  { title: "Project", links: [["Source code", REPO], ["License (MIT)", LICENSE], ["فارسی", `${REPO}/blob/main/README.fa.md`]] },
  { title: "Support", links: [["Donate", DONATE], ["Star on GitHub", REPO]] },
];

export function Footer() {
  return (
    <footer className="border-t border-white/[0.06]">
      <div className="mx-auto max-w-6xl px-5 pt-14">
        {/* a quiet ask, for the people who find it useful */}
        <div className="card relative flex flex-col items-start gap-5 overflow-hidden p-6 sm:flex-row sm:items-center sm:p-7">
          <div className="pointer-events-none absolute -top-24 -left-24 size-72 bg-[radial-gradient(closest-side,rgba(255,77,216,0.16),transparent)]" />
          <span className="relative grid size-11 shrink-0 place-items-center rounded-xl bg-[#ff4dd8]/15 ring-1 ring-[#ff4dd8]/25">
            <Heart size={19} className="fill-[#ff4dd8] text-[#ff4dd8]" />
          </span>
          <div className="relative flex-1">
            <h3 className="text-[16px] font-semibold">Keep Widgeto free</h3>
            <p className="mt-1 max-w-xl text-[14px] leading-relaxed text-ink-300">
              It has no ads, no account and no paid tier. If it earned a place on your desktop, a donation helps the next
              version along.
            </p>
          </div>
          <a href={DONATE} target="_blank" rel="noreferrer" className="btn btn-ghost relative h-11 shrink-0 px-5 text-[14px]">
            <Heart size={15} className="text-[#ff8fe6]" />
            Donate
          </a>
        </div>
      </div>

      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-5 py-14 sm:flex-row sm:justify-between">
        <div className="max-w-xs">
          <Logo />
          <p className="mt-4 text-[14px] leading-relaxed text-ink-400">
            Real desktop widgets, a Dynamic Island, and the everyday tools one shortcut away.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-x-16 gap-y-10 sm:flex">
          {COLS.map((c) => (
            <div key={c.title}>
              <h4 className="text-[13px] font-semibold text-ink-200">{c.title}</h4>
              <ul className="mt-4 space-y-2.5">
                {c.links.map(([label, href]) => (
                  <li key={label}>
                    <a href={href} target="_blank" rel="noreferrer" className="text-[14px] text-ink-400 transition-colors hover:text-white">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-5 pb-10 text-[13px] text-ink-500">
        © {new Date().getFullYear()} Widgeto · MIT licensed
      </div>
    </footer>
  );
}
