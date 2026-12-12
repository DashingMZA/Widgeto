import { lazy, Suspense, useCallback, useEffect, useState, type ComponentType } from "react";
import { AnimatePresence, MotionConfig } from "motion/react";
import { Tooltip } from "@base-ui/react/tooltip";
import ManagerChrome from "./chrome/ManagerChrome";
import Sidebar from "./chrome/Sidebar";
import ManagerBoard from "./board/ManagerBoard";
import WidgetPage from "./board/WidgetPage";
import UpdateDialog from "./updates/UpdateDialog";
import Onboarding from "./onboarding/Onboarding";
import { AboutTab } from "./about/AboutTab";
import { AiTab } from "./settings/tabs/AiTab";
import { AppearanceTab } from "./settings/tabs/AppearanceTab";
import { CaptureTab } from "./settings/tabs/CaptureTab";
import { IslandTab } from "./settings/tabs/IslandTab";
import { LayoutTab } from "./settings/tabs/LayoutTab";
import { ShortcutsTab } from "./settings/tabs/ShortcutsTab";
import { SystemTab } from "./settings/tabs/SystemTab";
import { useApp } from "./store";
import { TABS, type TabId } from "./settings/tabs";
import type { WidgetKind } from "@/shared/types/widget";
import { WIDGET_KINDS } from "@/shared/widgets/kinds";

const MachineTab = lazy(() => import("./machine/MachineTab"));

const PAGES: Record<Exclude<TabId, "desktop">, ComponentType> = {
  island: IslandTab,
  capture: CaptureTab,
  appearance: AppearanceTab,
  layout: LayoutTab,
  ai: AiTab,
  shortcuts: ShortcutsTab,
  machine: MachineTab,
  system: SystemTab,
  about: AboutTab,
};

/**
 * The visible manager: a sidebar and one page at a time. Mounted only while
 * the window is actually on screen — closing to the tray unmounts this whole
 * tree, which is the point: it is the heaviest thing in the app and it spends
 * most of its life invisible.
 */
export default function ManagerUI() {
  const [tab, setTab] = useState<TabId>("desktop");
  /** the widget whose settings are open on the desktop page */
  const [kind, setKind] = useState<WidgetKind | null>(null);

  const go = useCallback((id: TabId) => {
    setTab(id);
    setKind(null);
  }, []);
  const closeWidget = useCallback(() => setKind(null), []);

  // a particular page was asked for: by the island ("Open settings" on its Ask
  // tab), or by a page whose settings live with a widget ("widget:countdown")
  const request = useApp((s) => s.settingsRequest);
  const clearRequest = useApp((s) => s.clearSettingsRequest);
  useEffect(() => {
    if (!request) return;
    const id = TABS.find((t) => t.id === request.tab)?.id;
    const widget = WIDGET_KINDS.find((k) => request.tab === `widget:${k}`);
    if (id) go(id);
    else if (widget) {
      go("desktop");
      setKind(widget);
    }
    clearRequest();
  }, [request, clearRequest, go]);

  const update = useApp((s) => s.update);
  const reduceMotion = useApp((s) => s.settings.reduceMotion);
  // first run, or the tour asked for again from About
  const onboarded = useApp((s) => s.settings.onboarded);
  const replay = useApp((s) => s.onboardingReplay);
  const onboarding = !onboarded || replay;
  useEffect(() => {
    if (replay) go("desktop");
  }, [replay, go]);
  const autoArrangeNow = useApp((s) => s.autoArrangeNow);
  const redock = useApp((s) => s.redock);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (onboarding || e.defaultPrevented) return;
      const typing =
        // a switch, a choice or a slider is an input too, but nothing is typed in it
        e.target instanceof HTMLElement &&
        e.target.matches(
          "textarea, input:not([type=radio], [type=checkbox], [type=range], [type=color], [type=button])",
        );

      if (e.key === "Escape" && !typing) {
        // a dialog or an open list takes Esc for itself
        if (document.querySelector("[role=dialog], [role=listbox]")) return;
        go("desktop");
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod || typing) return;

      switch (e.key.toLowerCase()) {
        case ",":
          e.preventDefault();
          setKind(null);
          setTab((v) => (v === "desktop" ? "appearance" : "desktop"));
          break;
        case "g":
          e.preventDefault();
          autoArrangeNow();
          break;
        case "d":
          e.preventDefault();
          redock();
          break;
        case "l":
          e.preventDefault();
          update({ lockAll: !useApp.getState().settings.lockAll });
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [autoArrangeNow, redock, update, onboarding, go]);

  const Panel = tab === "desktop" ? null : PAGES[tab];

  return (
    <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>
      <Tooltip.Provider delay={350} closeDelay={80}>
        <div className="flex h-full w-full flex-col overflow-hidden rounded-lg bg-ink-950">
          <ManagerChrome minimal={onboarding} />

          <div className="relative flex min-h-0 flex-1">
            {/* the pages are not drawn behind a first run: there is nothing on them yet */}
            {(onboarded || replay) && (
              <div className="contents" inert={onboarding}>
                <Sidebar tab={tab} onTab={go} />
                <main className="shell-page me-2 mb-2 min-w-0 flex-1 overflow-hidden">
                  <div key={kind ?? tab} className={reduceMotion ? "h-full" : "page-in h-full"}>
                    {Panel ? (
                      <Suspense>
                        <Panel />
                      </Suspense>
                    ) : kind ? (
                      <WidgetPage kind={kind} onBack={closeWidget} />
                    ) : (
                      <ManagerBoard onOpen={setKind} />
                    )}
                  </div>
                </main>
              </div>
            )}
            <AnimatePresence>
              {onboarding && <Onboarding key={replay ? "replay" : "first"} replay={onboarded} />}
            </AnimatePresence>
          </div>
        </div>
        {!onboarding && <UpdateDialog />}
      </Tooltip.Provider>
    </MotionConfig>
  );
}
