import { useState } from "react";
import { Toggle } from "@/app/manager/ui";
import { useApp } from "@/app/manager/store";
import { setLowMemory } from "@/app/manager/desktop/startup";
import { useT } from "@/app/manager/i18n";

/**
 * The frontend half takes effect immediately — the blur goes, the polls
 * stretch. The native half is a set of WebView2 browser flags, and those are
 * read once when the runtime environment is created, so they only land on the
 * next launch. Saying so beats leaving the user to wonder.
 *
 * The flags are where the actual memory goes: turning off GPU compositing is
 * worth roughly a quarter of the app's committed memory, far more than
 * anything the JavaScript side can give back.
 */
export function LowMemoryToggle() {
  const t = useT();
  const on = useApp((st) => st.settings.lowMemory);
  const update = useApp((st) => st.update);
  const [pending, setPending] = useState(false);

  return (
    <div className="flex items-center gap-2">
      {pending && <span className="text-[11.5px] text-ink-400">{t("restart to finish")}</span>}
      <Toggle
        checked={on}
        label={t("Low-memory mode")}
        onChange={(v) => {
          update({ lowMemory: v });
          void setLowMemory(v);
          setPending(true);
        }}
      />
    </div>
  );
}
