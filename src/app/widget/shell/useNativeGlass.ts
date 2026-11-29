import { useEffect } from "react";
import { isTauri } from "@/shared/lib/env";

/**
 * Blur the desktop behind this widget's window while its tile is translucent.
 *
 * CSS backdrop-filter cannot do it: the window is a transparent webview, so
 * the only thing "behind" the tile inside the page is nothing. The blur comes
 * from the OS compositor instead, with the window clipped to the tile's shape
 * (see `glass.rs`). Rust re-cuts that shape itself on resize, so this only
 * has to speak up when the look changes.
 */
export function useNativeGlass(on: boolean, radius: number, circle: boolean) {
  useEffect(() => {
    if (!isTauri()) return;
    let stale = false;
    void (async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      if (stale) return;
      await invoke("widget_glass", { on, radius, circle }).catch(() => {});
    })();
    return () => {
      stale = true;
    };
  }, [on, radius, circle]);
}
