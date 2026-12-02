import type { CSSProperties } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";

/** A hue on the colour wheel, and how much of it. */
export type Tone = { hue: number; chroma?: number };

/**
 * An icon on its own small squircle: a deep ground with a bright icon of the
 * same hue, and the other way round when it is the one in use. The lightness
 * is fixed in manager.css, so any two tiles sit together.
 */
export function IconTile({
  icon: Icon,
  tone,
  size = 24,
  vivid = false,
  className,
}: {
  icon: LucideIcon;
  tone: Tone;
  size?: number;
  vivid?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      data-vivid={vivid}
      className={cn("icon-tile", className)}
      style={{ width: size, height: size, "--h": tone.hue, "--c": tone.chroma ?? 1 } as CSSProperties}
    >
      <Icon size={Math.round(size * 0.58)} strokeWidth={2.1} />
    </span>
  );
}
