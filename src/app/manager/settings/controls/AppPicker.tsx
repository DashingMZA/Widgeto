import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Check, Search } from "lucide-react";
import { installedApps, type LaunchItem } from "@/shared/ipc/commands";
import { useLaunchIcon } from "@/shared/lib/useLaunchIcon";
import { cn } from "@/app/manager/ui";
import { useT } from "@/app/manager/i18n";

/** Loads its icon only once it scrolls into view — the list runs to hundreds. */
function LazyIcon({ target }: { target: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  return (
    <span ref={ref} className="grid size-6 shrink-0 place-items-center">
      {seen ? <Icon target={target} /> : <span className="size-5 rounded-md bg-white/6" />}
    </span>
  );
}

function Icon({ target }: { target: string }) {
  const src = useLaunchIcon(target);
  return src ? (
    <img src={src} alt="" width={22} height={22} draggable={false} className="object-contain" />
  ) : (
    <span className="size-5 rounded-md bg-white/6" />
  );
}

/**
 * Pick any number of installed apps — everything in the Start menu's "All
 * apps" list, Store apps included. Apps already in the list show as added.
 */
export function AppPicker({
  open,
  onOpenChange,
  existing,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existing: LaunchItem[];
  onAdd: (apps: LaunchItem[]) => void;
}) {
  const t = useT();
  const [apps, setApps] = useState<LaunchItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Map<string, LaunchItem>>(new Map());

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setPicked(new Map());
    let alive = true;
    installedApps()
      .then((list) => {
        if (!alive) return;
        setApps(list);
        setFailed(false);
      })
      .catch(() => {
        if (!alive) return;
        setApps([]);
        setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  const have = useMemo(() => new Set(existing.map((e) => e.url.toLowerCase())), [existing]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!apps) return [];
    return q ? apps.filter((a) => a.name.toLowerCase().includes(q)) : apps;
  }, [apps, query]);

  const toggle = (a: LaunchItem) =>
    setPicked((prev) => {
      const next = new Map(prev);
      if (next.has(a.url)) next.delete(a.url);
      else next.set(a.url, a);
      return next;
    });

  const confirm = () => {
    if (picked.size === 0) return;
    // alphabetical, the order the list shows them in, not the order clicked
    onAdd([...picked.values()].sort((a, b) => a.name.localeCompare(b.name)));
    onOpenChange(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-980 bg-black/60 backdrop-blur-sm" />
        <Dialog.Popup
          className="popup fixed top-1/2 left-1/2 z-990 flex max-h-[80vh] w-105 -translate-x-1/2
                     -translate-y-1/2 flex-col rounded-2xl border border-white/8 bg-ink-850/95 p-4
                     backdrop-blur-xl shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] outline-none"
        >
          <Dialog.Title className="text-[15px] font-semibold text-white">{t("Add apps")}</Dialog.Title>
          <Dialog.Description className="mt-0.5 text-[11.5px] text-ink-500">
            {t("Everything in your Start menu, Store apps included.")}
          </Dialog.Description>

          <label className="field mt-3 flex h-8 items-center gap-2 text-[12.5px]">
            <Search size={13} className="shrink-0 text-ink-500" />
            <input
              autoFocus
              dir="auto"
              className="min-w-0 flex-1 bg-transparent outline-none"
              placeholder={t("Search apps")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && shown.length === 1 && !have.has(shown[0].url.toLowerCase())) {
                  toggle(shown[0]);
                }
              }}
            />
          </label>

          <div className="mt-2 min-h-40 flex-1 overflow-y-auto rounded-xl border border-white/6 bg-black/15 p-1">
            {apps === null ? (
              <div className="px-3 py-6 text-center text-[12px] text-ink-500">{t("Looking for your apps…")}</div>
            ) : shown.length === 0 ? (
              <div className="px-3 py-6 text-center text-[12px] text-ink-500">
                {failed ? t("The app list needs the desktop app.") : t("No apps match.")}
              </div>
            ) : (
              shown.map((a) => {
                const added = have.has(a.url.toLowerCase());
                const on = picked.has(a.url);
                return (
                  <button
                    key={a.url}
                    disabled={added}
                    onClick={() => toggle(a)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start text-[12.5px] transition-colors",
                      added ? "cursor-default opacity-45" : "hover:bg-white/6",
                      on && "bg-white/8",
                    )}
                  >
                    <LazyIcon target={a.url} />
                    <span dir="auto" className="min-w-0 flex-1 truncate text-start text-ink-100">
                      {a.name}
                    </span>
                    {added ? (
                      <span className="shrink-0 text-[10.5px] text-ink-500">{t("Added")}</span>
                    ) : (
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded-[5px] border transition-colors",
                          on ? "border-transparent text-black" : "border-white/20",
                        )}
                        style={on ? { background: "var(--accent)" } : undefined}
                      >
                        {on && <Check size={11} strokeWidth={3} />}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-3 flex items-center justify-end gap-2">
            <Dialog.Close className="btn">{t("Cancel")}</Dialog.Close>
            <button
              className="btn font-semibold text-black disabled:opacity-40"
              style={{ background: "var(--accent)" }}
              disabled={picked.size === 0}
              onClick={confirm}
            >
              {picked.size > 1 ? t("Add {n} apps", { n: picked.size }) : t("Add")}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
