import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Whether the demos inside are worth animating right now: on screen (or about
 * to be) and in a visible tab. Every ticking hook reads this, so a section
 * that has scrolled away stops re-rendering and its CSS animations pause.
 */
const LiveContext = createContext(true);

export const useLive = () => useContext(LiveContext);

export function Live({ children, className, margin = "200px" }: { children: ReactNode; className?: string; margin?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(false);
  const [tabVisible, setTabVisible] = useState(() => typeof document === "undefined" || !document.hidden);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [margin]);

  useEffect(() => {
    const on = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);

  const live = onScreen && tabVisible;
  return (
    <LiveContext.Provider value={live}>
      <div ref={ref} className={className} data-paused={live ? undefined : ""}>
        {children}
      </div>
    </LiveContext.Provider>
  );
}

/** `setInterval` that only runs while its section is live. */
export function useInterval(fn: () => void, ms: number | null) {
  const live = useLive();
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    if (!live || ms === null) return;
    const t = setInterval(() => fnRef.current(), ms);
    return () => clearInterval(t);
  }, [live, ms]);
}

/** True on phones and tablets, where there is no hover and drags fight scrolling. */
export function useCoarsePointer() {
  const [coarse, setCoarse] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const on = () => setCoarse(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return coarse;
}
