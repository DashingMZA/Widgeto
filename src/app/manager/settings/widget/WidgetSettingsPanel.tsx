import type { WidgetKind } from "@/shared/types/widget";
import { POLLING } from "@/shared/widgets/config";
import { AppearanceSection } from "./AppearanceSection";
import { RefreshRateSection } from "./RefreshRateSection";
import { KIND_PANELS } from "./panels";
import { useT } from "@/app/manager/i18n";

/** Everything one widget exposes: shared appearance, then its own options. */
export default function WidgetSettingsPanel({ kind }: { kind: WidgetKind }) {
  const t = useT();
  const Panel = KIND_PANELS[kind];
  return (
    <div className="space-y-4">
      <section>
        <h2 className="mb-1.5 px-0.5 text-[11.5px] font-semibold text-ink-400">{t("Look")}</h2>
        <div className="card divide-y divide-white/5 px-3.5">
          <AppearanceSection kind={kind} />
        </div>
      </section>
      {(Panel || POLLING[kind]) && (
        <section>
          <h2 className="mb-1.5 px-0.5 text-[11.5px] font-semibold text-ink-400">{t("Options")}</h2>
          <div className="card divide-y divide-white/5 px-3.5">
            {Panel && <Panel kind={kind} />}
            <RefreshRateSection kind={kind} />
          </div>
        </section>
      )}
    </div>
  );
}
