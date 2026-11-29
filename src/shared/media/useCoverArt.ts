import { useEffect, useState } from "react";
import { vividColour } from "./colour";

export interface Cover {
  /** a data: URL, or null while there is none */
  src: string | null;
  /** the cover's most vivid colour, when it has one */
  tint: string | null;
}

const NONE: Cover = { src: null, tint: null };

/**
 * The cover for the track named by `key`, loaded once per track. Players
 * often publish the cover a moment — sometimes seconds — after the title, so
 * a missing cover is asked for again a few times before giving up.
 */
export function useCoverArt(key: string | null, load: () => Promise<string | null>): Cover {
  const [art, setArt] = useState<(Cover & { key: string }) | null>(null);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    let tries = 0;
    let t: ReturnType<typeof setTimeout>;
    const run = async () => {
      const src = await load().catch(() => null);
      const tint = src ? await vividColour(src) : null;
      if (!alive) return;
      setArt({ key, src, tint });
      if (!src && ++tries < 10) t = setTimeout(run, 2000);
    };
    void run();
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // `load` is a fresh closure every render; the track is what matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return art && art.key === key ? art : NONE;
}
