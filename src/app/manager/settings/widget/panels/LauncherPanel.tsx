import { useApp } from "@/app/manager/store";
import { configOf } from "@/shared/widgets/config";
import type { WidgetKind } from "@/shared/types/widget";
import { useT } from "@/app/manager/i18n";
import { LaunchList } from "../../controls/LaunchList";

/** Editable, ordered list of apps, sites, files and folders for Quick Launch. */
export function LauncherPanel({ kind }: { kind: WidgetKind }) {
  const t = useT();
  const stored = useApp((s) => s.widgets.find((w) => w.kind === kind)?.config);
  const setConfig = useApp((s) => s.setConfig);
  const c = configOf("launcher", stored);

  return (
    <div className="py-1.5">
      <div className="mb-1.5 text-[12px] font-medium text-ink-100">
        {t("Shortcuts")}
        <span className="ms-1.5 text-[10.5px] text-ink-500">
          {t("apps, sites, files or folders — the first ones fit on the widget")}
        </span>
      </div>
      <LaunchList
        items={c.links}
        onChange={(links) => setConfig(kind, { links })}
        empty={t("Nothing pinned yet.")}
      />
    </div>
  );
}
