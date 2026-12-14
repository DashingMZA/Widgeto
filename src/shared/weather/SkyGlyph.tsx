import type { Weather } from "@/shared/ipc/commands";

const CLOUD = "M7 19.4a5 5 0 0 1-.5-9.97A6.4 6.4 0 0 1 18.6 10.6a4.45 4.45 0 0 1-.5 8.8Z";
const MOON = "M20.4 14.6A8.7 8.7 0 0 1 9.4 3.6a8.7 8.7 0 1 0 11 11Z";
const SUN = "#ffd028";
const RAYS = Array.from({ length: 8 }, (_, i) => i * 45);

const Sun = ({ at = "" }: { at?: string }) => (
  <g transform={at} fill={SUN} stroke={SUN} strokeWidth="2" strokeLinecap="round">
    <circle cx="12" cy="12" r="4.9" stroke="none" />
    {RAYS.map((a) => (
      <path key={a} d="M12 3.3V1.7" transform={`rotate(${a} 12 12)`} />
    ))}
  </g>
);
/** A cloud lifted to leave room for what falls from it. */
const High = () => <path d={CLOUD} transform="translate(0 -4.2)" />;

/** Filled weather marks for the sky tile, drawn to sit beside a word in white. */
export function SkyGlyph({ icon, night, size }: { icon: Weather["icon"]; night: boolean; size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="#fff" aria-hidden className="shrink-0">
      {icon === "sun" && (night ? <path d={MOON} fill="#ffe9ad" /> : <Sun />)}
      {icon === "part" && (
        <>
          {night ? <path d={MOON} fill="#ffe9ad" transform="translate(9.4 .4) scale(.6)" /> : <Sun at="translate(8 -.6) scale(.68)" />}
          <path d={CLOUD} transform="translate(-.6 2.4)" />
        </>
      )}
      {icon === "cloud" && <path d={CLOUD} />}
      {icon === "fog" && (
        <>
          <High />
          <path d="M5 18.4h14M8 22h8" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" opacity="0.75" />
        </>
      )}
      {icon === "rain" && (
        <>
          <High />
          <path d="m8 18-1.3 3.4M12.6 18l-1.3 3.4M17.2 18l-1.3 3.4" stroke="#8fd0ff" strokeWidth="1.9" strokeLinecap="round" />
        </>
      )}
      {icon === "snow" && (
        <>
          <High />
          <path d="M7.4 18.6h.01M12 21.4h.01M16.6 18.6h.01" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {icon === "storm" && (
        <>
          <High />
          <path d="m12.9 13.6-4.2 5.5h3l-1.3 4.2 4.9-6h-3l1.5-3.7Z" fill={SUN} />
        </>
      )}
    </svg>
  );
}
