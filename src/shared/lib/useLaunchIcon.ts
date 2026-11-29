import { useEffect, useState } from "react";
import { launchIcon } from "@/shared/ipc/commands";

const APPS_FOLDER = /^shell:appsfolder\\/i;
const WEB = /^https?:\/\//i;
const DRIVE_PATH = /^[a-zA-Z]:[\\/]|^\\\\/;

export type TargetKind = "web" | "app" | "folder" | "file" | "other";

/** What sort of thing a launch target is, for picking a fallback glyph. */
export function targetKind(url: string): TargetKind {
  const u = url.trim();
  if (WEB.test(u)) return "web";
  if (APPS_FOLDER.test(u) || /\.(exe|lnk|bat|cmd|msc)$/i.test(u)) return "app";
  if (DRIVE_PATH.test(u)) return /\.[a-z0-9]{1,5}$/i.test(u) ? "file" : "folder";
  return "other";
}

/**
 * One request per target per window, shared by every tile that shows it —
 * the picker can list a few hundred apps, and the Rust side keeps its own
 * cache across windows on top of this.
 */
const cache = new Map<string, Promise<string | null>>();

function load(target: string): Promise<string | null> {
  let hit = cache.get(target);
  if (!hit) {
    hit = launchIcon(target).catch(() => null);
    cache.set(target, hit);
  }
  return hit;
}

/** The icon for a launch target as a data URL, or null while loading / when there is none. */
export function useLaunchIcon(target: string): string | null {
  const [icon, setIcon] = useState<{ target: string; src: string | null } | null>(null);

  useEffect(() => {
    let alive = true;
    void load(target).then((src) => {
      if (alive) setIcon({ target, src });
    });
    return () => {
      alive = false;
    };
  }, [target]);

  return icon?.target === target ? icon.src : null;
}
