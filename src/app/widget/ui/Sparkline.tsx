import { useId } from "react";

/**
 * A price line with a soft fill beneath it. Scales to whatever box it is put
 * in; the stroke keeps its width however the box is stretched.
 */
export function Sparkline({
  points,
  colour,
  height,
  fill = true,
}: {
  points: number[];
  colour: string;
  height: number;
  fill?: boolean;
}) {
  // React ids carry characters a url(#…) reference does not survive
  const id = `spark${useId().replace(/[^\w-]/g, "")}`;
  if (points.length < 2) return null;

  const W = 100;
  const lo = Math.min(...points);
  const hi = Math.max(...points);
  const span = hi - lo || 1;
  // a little headroom so the stroke is never clipped at the extremes
  const y = (v: number) => 2 + (1 - (v - lo) / span) * (height - 4);
  const x = (i: number) => (i / (points.length - 1)) * W;
  const line = points.map((v, i) => `${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ");

  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      preserveAspectRatio="none"
      width="100%"
      height={height}
      className="block overflow-visible"
      aria-hidden
    >
      {fill && (
        <>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={colour} stopOpacity="0.28" />
              <stop offset="1" stopColor={colour} stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points={`0,${height} ${line} ${W},${height}`} fill={`url(#${id})`} />
        </>
      )}
      <polyline
        points={line}
        fill="none"
        stroke={colour}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
