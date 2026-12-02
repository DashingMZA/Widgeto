import { Check, Copy, FolderOpen, Github, Globe, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import { useApp } from "@/app/manager/store";
import { Page } from "@/app/manager/ui";
import { PageIcon } from "@/app/manager/settings/PageIcon";
import { Mark } from "@/app/manager/chrome/ManagerChrome";
import { openExternal } from "@/app/manager/lib/window";
import { WIDGETS } from "@/app/manager/widgets/catalogue";
import { isTauri } from "@/shared/lib/env";
import { useBuild } from "./useBuild";
import { useT } from "@/app/manager/i18n";

const YEAR = new Date().getFullYear();
const WEBSITE = "https://mxqius.github.io/Widgeto/";
const REPO = "https://github.com/mxqius/widgeto";

export function AboutTab() {
  const t = useT();
  const b = useBuild();
  const live = useApp((s) => s.widgets.filter((w) => w.open).length);
  const replayTour = useApp((s) => s.setOnboardingReplay);
  const [copied, setCopied] = useState(false);

  const diagnostics = [
    `Widgeto ${b.version}`,
    `${b.platform} (${b.arch})`,
    `Renderer ${b.renderer}`,
    `${live} of ${WIDGETS.length} widgets active`,
  ].join("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(diagnostics);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked; the values are on screen anyway */
    }
  };

  const openData = async () => {
    if (!isTauri()) return;
    try {
      const { appConfigDir } = await import("@tauri-apps/api/path");
      const { openPath } = await import("@tauri-apps/plugin-opener");
      await openPath(await appConfigDir());
    } catch (err) {
      console.error("Failed to open app data folder", err);
    }
  };

  return (
    <Page icon={<PageIcon id="about" size={34} vivid />} title={t("About")}>
      <div className="space-y-3">
        <div className="card flex items-center gap-4 p-4">
          <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-(--accent-soft)">
            <Mark size={26} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="heading text-[15px]">Widgeto</span>
              <span dir="ltr" className="chip tabular-nums">{b.version}</span>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-400">
              {t("Desktop widgets that live right on your desktop — a clock, your weather, tasks, notes and more, always in view and always where you left them.")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button className="btn" onClick={() => void openExternal(WEBSITE)}>
            <Globe size={13} /> {t("Website")}
          </button>
          <button className="btn" onClick={() => void openExternal(REPO)}>
            <Github size={13} /> {t("GitHub")}
          </button>
          <button className="btn" onClick={() => replayTour(true)}>
            <Sparkles size={13} /> {t("Replay welcome tour")}
          </button>
        </div>

        <div className="card p-4">
          <h2 className="mb-1 text-[12px] font-semibold text-ink-200">{t("Privacy")}</h2>
          <p className="text-[12px] leading-relaxed text-ink-400">
            {t("Widgeto runs entirely on your machine. There's no account, no sign-in and nothing about you is collected or sent anywhere. Weather and market prices come from public data providers — Open-Meteo, CoinGecko, ExchangeRate-API and, for the rial and toman, Nobitex — purely to show you current conditions and prices; everything else (your notes, tasks and settings) never leaves this device.")}
          </p>
        </div>

        <div className="card p-4">
          <h2 className="mb-1 text-[12px] font-semibold text-ink-200">{t("Support")}</h2>
          <p className="text-[12px] leading-relaxed text-ink-400">
            {t("If something isn't working right, copy this and include it when you report the issue.")}
          </p>
          <pre
            dir="ltr"
            className="mt-2.5 overflow-x-auto rounded-md bg-black/25 p-2.5 font-mono text-[11px] leading-relaxed text-ink-400"
          >
            {diagnostics}
          </pre>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <button className="btn" onClick={copy}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? t("Copied") : t("Copy diagnostic info")}
            </button>
            <button className="btn" onClick={openData}>
              <FolderOpen size={13} /> {t("Open app data folder")}
            </button>
            <button className="btn" onClick={() => window.location.reload()}>
              <RefreshCw size={13} /> {t("Restart Widgeto")}
            </button>
          </div>
        </div>

        <p className="pt-1 pb-2 text-center text-[11px] text-ink-500">
          {t("Developed by MXQIUS")} · {t("© {year} Widgeto. All rights reserved.", { year: String(YEAR) })}
        </p>
      </div>
    </Page>
  );
}
