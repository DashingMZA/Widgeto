import { useEffect, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { ChevronDown, LoaderCircle, LocateFixed, MapPin, Search } from "lucide-react";
import { fetchWhereami, searchPlaces, type Place } from "@/shared/ipc/commands";
import { getLang } from "@/shared/i18n/locale";
import { cn } from "@/app/manager/ui";
import { useT } from "@/app/manager/i18n";

export type PickedCity = {
  place: string;
  country: string | null;
  lat: number | null;
  lon: number | null;
};

/** "🇮🇷" from "IR" — regional indicator letters, no image needed. */
const flag = (cc: string | null) =>
  cc && /^[A-Za-z]{2}$/.test(cc)
    ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)))
    : "";

/**
 * Pick a city from the geocoder's own list rather than typing a name and
 * hoping it resolves to the right one. What is stored is the place's
 * coordinates, so two Springfields can never be mixed up again.
 */
export function CityPicker({ value, onPick }: { value: PickedCity; onPick: (c: PickedCity) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Place[]>([]);
  const [state, setState] = useState<"idle" | "busy" | "none" | "error">("idle");
  const [active, setActive] = useState(0);
  const [locating, setLocating] = useState<"idle" | "busy" | "error">("idle");
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setHits([]);
    setState("idle");
    setLocating("idle");
  }, [open]);

  // ask as the user types, but not on every keystroke
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      setState("idle");
      return;
    }
    setState("busy");
    let alive = true;
    const id = setTimeout(() => {
      searchPlaces(q, getLang())
        .then((r) => {
          if (!alive) return;
          setHits(r);
          setActive(0);
          setState(r.length ? "idle" : "none");
        })
        .catch(() => alive && setState("error"));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [query]);

  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (p: Place) => {
    onPick({ place: p.name, country: p.countryCode, lat: p.lat, lon: p.lon });
    setOpen(false);
  };

  const locate = async () => {
    setLocating("busy");
    try {
      const r = await fetchWhereami();
      if (!r.city || r.lat == null || r.lon == null) throw new Error("no fix");
      onPick({ place: r.city, country: null, lat: r.lat, lon: r.lon });
      setOpen(false);
    } catch {
      setLocating("error");
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!hits.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % hits.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i - 1 + hits.length) % hits.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(hits[active]);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        className="flex h-8 max-w-52 min-w-40 items-center gap-2 rounded-lg border border-white/[0.07]
                   bg-white/[0.035] px-2.5 text-[12.5px] text-ink-100 outline-none transition-colors hover:bg-white/6"
      >
        <MapPin size={13} className="shrink-0 text-ink-500" />
        <span dir="auto" className="min-w-0 flex-1 truncate text-start">
          {value.place || t("Pick a city")}
        </span>
        {value.country && <span className="shrink-0 text-[12px]">{flag(value.country)}</span>}
        <ChevronDown size={13} className="shrink-0 text-ink-500" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-980 bg-black/60 backdrop-blur-sm" />
        <Dialog.Popup
          className="popup fixed top-1/2 left-1/2 z-990 flex max-h-[80vh] w-100 -translate-x-1/2
                     -translate-y-1/2 flex-col rounded-2xl border border-white/8 bg-ink-850/95 p-4
                     backdrop-blur-xl shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] outline-none"
        >
          <Dialog.Title className="text-[15px] font-semibold text-white">{t("Choose a city")}</Dialog.Title>
          <Dialog.Description className="mt-0.5 text-[11.5px] text-ink-500">
            {t("Search by name, then pick the right one from the list.")}
          </Dialog.Description>

          <label className="field mt-3 flex h-8 items-center gap-2 text-[12.5px]">
            <Search size={13} className="shrink-0 text-ink-500" />
            <input
              autoFocus
              dir="auto"
              className="min-w-0 flex-1 bg-transparent outline-none"
              placeholder={t("City name, e.g. Tehran")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKey}
            />
            {state === "busy" && <LoaderCircle size={13} className="shrink-0 animate-spin text-ink-500" />}
          </label>

          <div
            ref={list}
            role="listbox"
            className="mt-2 min-h-44 flex-1 overflow-y-auto rounded-xl border border-white/6 bg-black/15 p-1"
          >
            {query.trim().length < 2 ? (
              <button
                onClick={() => void locate()}
                disabled={locating === "busy"}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-start text-[12.5px] transition-colors hover:bg-white/6"
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-md bg-white/6">
                  {locating === "busy" ? (
                    <LoaderCircle size={13} className="animate-spin" />
                  ) : (
                    <LocateFixed size={13} style={{ color: "var(--accent)" }} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-ink-100">{t("Use my location")}</span>
                  <span className="block text-[10.5px] text-ink-500">
                    {locating === "error"
                      ? t("Couldn't work out where you are. Search instead.")
                      : t("Roughly, from your internet connection")}
                  </span>
                </span>
              </button>
            ) : state === "none" ? (
              <div className="px-3 py-6 text-center text-[12px] text-ink-500">{t("No places match.")}</div>
            ) : state === "error" ? (
              <div className="px-3 py-6 text-center text-[12px] text-ink-500">
                {t("The search needs the desktop app and a connection.")}
              </div>
            ) : (
              hits.map((p, i) => {
                const where = [p.region, p.country].filter(Boolean).join(", ");
                return (
                  <button
                    key={`${p.id}-${p.lat}-${p.lon}`}
                    role="option"
                    aria-selected={i === active}
                    data-i={i}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(p)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start text-[12.5px] transition-colors",
                      i === active && "bg-white/8",
                    )}
                  >
                    <span className="grid size-6 shrink-0 place-items-center text-[15px]">
                      {flag(p.countryCode) || <MapPin size={13} className="text-ink-500" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span dir="auto" className="block truncate text-start text-ink-100">{p.name}</span>
                      {where && (
                        <span dir="auto" className="block truncate text-start text-[10.5px] text-ink-500">
                          {where}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-3 flex items-center justify-end">
            <Dialog.Close className="btn">{t("Cancel")}</Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
