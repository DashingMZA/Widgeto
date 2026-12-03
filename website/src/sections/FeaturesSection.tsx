import {
  Compass,
  EyeOff,
  Feather,
  Keyboard,
  Languages,
  LayoutDashboard,
  LayoutGrid,
  Magnet,
  MicVocal,
  Monitor,
  NotebookPen,
  Palette,
  PanelTop,
  RefreshCw,
  ScanText,
  Users,
} from "lucide-react";
import { Reveal, SectionHead } from "../components/Reveal";
import { useT } from "../lib/i18n";

const ICONS = [
  Magnet,
  LayoutGrid,
  Monitor,
  EyeOff,
  ScanText,
  NotebookPen,
  MicVocal,
  LayoutDashboard,
  Palette,
  Users,
  Keyboard,
  PanelTop,
  Languages,
  Compass,
  RefreshCw,
  Feather,
];

export function FeaturesSection() {
  const { t } = useT();
  return (
    <section id="more" className="relative py-20 sm:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead n="04" label={t.more.label} title={<>{t.more.a} <span className="serif">{t.more.b}</span></>}>
          {t.more.text}
        </SectionHead>

        <div className="mt-14 grid grid-cols-2 gap-x-5 sm:gap-x-8 lg:grid-cols-4">
          {t.more.items.map(([title, text], i) => {
            const Icon = ICONS[i];
            return (
            <Reveal key={title} delay={(i % 4) * 0.04} className="group border-t border-line py-4 sm:py-5">
              <div className="flex items-center gap-2.5">
                <Icon size={17} className="shrink-0 text-faint transition-colors group-hover:text-[#ff4dd8]" />
                <h3 className="text-[14px] font-semibold tracking-tight sm:text-[15px]">{title}</h3>
              </div>
              <p className="mt-1.5 text-[13px] leading-snug text-mute sm:text-[14px]">{text}</p>
            </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
