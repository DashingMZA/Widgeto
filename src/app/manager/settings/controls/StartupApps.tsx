import { useEffect, useState } from "react";
import { Play, TriangleAlert } from "lucide-react";
import { Picker } from "@/app/manager/ui";
import { useApp } from "@/app/manager/store";
import { isAutostartEnabled, setAutostart } from "@/app/manager/desktop/startup";
import { runStartupAppsNow, setStartupApps } from "@/shared/ipc/commands";
import { useT } from "@/app/manager/i18n";
import { LaunchList } from "./LaunchList";

const GAPS = ["0", "1", "2", "5", "10", "30"] as const;

/**
 * The apps Widgeto opens for you when Windows starts, in the order listed.
 * They only run on the login launch, so the section says so plainly when
 * Launch at login is off.
 */
export function StartupApps() {
  const t = useT();
  const apps = useApp((s) => s.settings.startupApps);
  const gap = useApp((s) => s.settings.startupAppsGap);
  const atLogin = useApp((s) => s.settings.launchAtLogin);
  const update = useApp((s) => s.update);

  // the OS registration is the truth; our setting can be stale
  const [registered, setRegistered] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void isAutostartEnabled().then((v) => alive && setRegistered(v));
    return () => {
      alive = false;
    };
  }, [atLogin]);

  const [ran, setRan] = useState(false);
  const tryNow = async () => {
    try {
      // make sure the file holds exactly what is on screen before it runs
      await setStartupApps(apps, gap);
      await runStartupAppsNow();
      setRan(true);
      setTimeout(() => setRan(false), 2500);
    } catch {
      /* only available in the desktop app */
    }
  };

  return (
    <div className="px-4 py-3">
      <div className="mb-2 flex items-start justify-between gap-6">
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-ink-100">{t("Open apps at startup")}</div>
          <div className="mt-0.5 text-[11.5px] leading-relaxed text-ink-500">
            {t("When Windows starts, Widgeto opens these one after another, top to bottom.")}
          </div>
        </div>
        <button className="btn shrink-0" disabled={apps.length === 0} onClick={() => void tryNow()}>
          <Play size={12} /> {ran ? t("Opening…") : t("Try it now")}
        </button>
      </div>

      {registered === false && apps.length > 0 && (
        <div className="mb-2 flex items-center gap-2 rounded-lg border border-amber-300/15 bg-amber-300/6 px-2.5 py-1.5 text-[11.5px] text-amber-100/90">
          <TriangleAlert size={13} className="shrink-0 text-amber-300" />
          <span className="min-w-0 flex-1">{t("Launch at login is off, so these won’t open on their own.")}</span>
          <button
            className="btn h-6 shrink-0 px-2 text-[11px]"
            onClick={async () => {
              const on = await setAutostart(true);
              setRegistered(on);
              update({ launchAtLogin: on });
            }}
          >
            {t("Turn it on")}
          </button>
        </div>
      )}

      <LaunchList
        items={apps}
        numbered
        onChange={(startupApps) => update({ startupApps })}
        empty={t("No startup apps yet.")}
      />

      <div className="mt-3 flex items-center justify-between gap-6">
        <div className="min-w-0">
          <div className="text-[12px] font-medium text-ink-100">{t("Time between apps")}</div>
          <div className="mt-0.5 text-[11px] text-ink-500">
            {t("A short pause keeps the first few seconds after login from bogging down.")}
          </div>
        </div>
        <Picker
          value={String(gap)}
          onChange={(v) => update({ startupAppsGap: Number(v) })}
          options={GAPS.map((g) => ({
            value: g,
            label: g === "0" ? t("No pause") : t("{n} s", { n: g }),
          }))}
        />
      </div>
    </div>
  );
}
