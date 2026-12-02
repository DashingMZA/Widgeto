import type { Settings } from "@/shared/types/settings";

/** Two app windows and two widgets, stacked the way each desktop layer stacks them. */
export function LayerPreview({ layer }: { layer: Settings["layer"] }) {
  const back = <Window key="back" x={14} y={12} w={78} h={50} />;
  const front = <Window key="front" x={70} y={44} w={76} h={46} />;
  const tiles = (
    <g key="tiles">
      <rect x="34" y="40" width="40" height="40" rx="8" fill="#fbfbfa" />
      <rect x="82" y="22" width="40" height="40" rx="8" fill="#0a0a0b" />
    </g>
  );
  const order =
    layer === "desktop" ? [tiles, back, front] : layer === "normal" ? [back, tiles, front] : [back, front, tiles];
  return (
    <span className="stage block">
      <svg viewBox="0 0 160 100" className="relative block w-full" aria-hidden>
        {order}
      </svg>
    </span>
  );
}

function Window({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="5" fill="#85898f" stroke="#fff" strokeOpacity="0.25" />
      <path d={`M${x} ${y + 5}a5 5 0 0 1 5-5h${w - 10}a5 5 0 0 1 5 5v6h${-w}z`} fill="#5c6065" />
    </g>
  );
}
