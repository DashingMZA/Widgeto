import { Logo } from "./Logo";
import { DONATE, ISSUES, LICENSE, README, RELEASES, REPO } from "../lib/links";
import { useT } from "../lib/i18n";

export function Footer() {
  const { t, lang, num } = useT();
  const links = [
    [t.footer.download, RELEASES],
    [t.footer.docs, lang === "fa" ? `${REPO}/blob/main/README.fa.md` : README],
    [t.footer.issues, ISSUES],
    [t.footer.source, REPO],
    [t.footer.donate, DONATE],
  ];
  return (
    <footer>
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-5 py-10 sm:flex-row sm:justify-between">
        <Logo />
        <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2">
          {links.map(([label, href]) => (
            <a key={href} href={href} target="_blank" rel="noreferrer" className="text-[13.5px] text-mute transition-colors hover:text-coal">
              {label}
            </a>
          ))}
        </nav>
        <a href={LICENSE} target="_blank" rel="noreferrer" className="text-[13px] text-faint hover:text-mute">
          © {num(new Date().getFullYear()).replace(/[٬,]/g, "")} · MIT
        </a>
      </div>
    </footer>
  );
}
