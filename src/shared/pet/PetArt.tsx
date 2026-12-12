import type { CSSProperties, ReactNode } from "react";

/**
 * The pets, drawn sitting and facing you on a 100 × 100 board: a tabby cat
 * with slit pupils, a rabbit with upright ears and big hind feet, a fox with a
 * pointed white-cheeked face and a brush of a tail, and a drop of jelly. Each
 * is its own drawing; they share only how they move and how they feel.
 *
 * Used by the Pet widget, and still by the manager's previews of it.
 */
export type Species = "cat" | "bun" | "blob" | "fox";

export interface PetPose {
  eyes: "open" | "shut" | "glad";
  mouth: "calm" | "glad" | "flat";
  /** where it looks, from the middle: about ±4 across and ±2.6 down */
  look: { x: number; y: number };
  /** ears up: something has its attention */
  perked: boolean;
  /** lying down, asleep */
  asleep: boolean;
  tail: "still" | "slow" | "fast";
}

export const STILL: PetPose = {
  eyes: "open", mouth: "calm", look: { x: 0, y: 0 }, perked: false, asleep: false, tail: "still",
};

/* ------------------------------------------------------------ the colours */

interface Coat {
  coat: string;
  /** stripes, folds, the far side of things */
  shade: string;
  /** muzzle, chest, the tip of a tail */
  light: string;
  /** socks and the backs of ears */
  dark: string;
  inner: string;
  nose: string;
  iris: string;
}

const NATURAL: Record<Species, Coat> = {
  cat: { coat: "#f3a860", shade: "#d67d35", light: "#fff3e3", dark: "#a85a22", inner: "#f7b7a8", nose: "#e8798a", iris: "#8fce6f" },
  bun: { coat: "#cfab8b", shade: "#b08a69", light: "#fbf3ea", dark: "#8d6a4d", inner: "#f2b9b3", nose: "#e58b95", iris: "#5a3a28" },
  fox: { coat: "#f07f36", shade: "#cf5f1f", light: "#fff6ee", dark: "#43291f", inner: "#5d3a2c", nose: "#2a1a16", iris: "#f2b640" },
  blob: { coat: "#6fd6b4", shade: "#3fb491", light: "#e6fff6", dark: "#1f7a60", inner: "#b6f3de", nose: "#1b1b1f", iris: "#1b1b1f" },
};

/** The animal's own colours, or the same markings in a colour of your own. */
export function coatOf(species: Species, hue: number | null): Coat {
  const own = NATURAL[species];
  if (hue === null) return own;
  return {
    ...own,
    coat: `hsl(${hue} 74% 71%)`,
    shade: `hsl(${hue} 58% 57%)`,
    light: `hsl(${hue} 80% 96%)`,
    dark: `hsl(${hue} 36% 27%)`,
    inner: species === "fox" ? `hsl(${hue} 36% 36%)` : `hsl(${hue} 88% 83%)`,
  };
}

const INK = "#1b1b1f";

/* ------------------------------------------------------------- the pieces */

/** Moves and settles rather than jumping; the widget redraws it now and then. */
const ease = (transform: string, origin: string, ms = 260): CSSProperties => ({
  transform,
  transformOrigin: origin,
  transition: `transform ${ms}ms cubic-bezier(0.3, 0.9, 0.4, 1)`,
});

/** The head turns a little toward what it looks at, and rests on the paws asleep. */
function Head({ pose, rest, children }: { pose: PetPose; rest: number; children: ReactNode }) {
  const { x, y } = pose.look;
  return (
    <g
      style={
        pose.asleep
          ? ease(`translate(-3px, ${rest}px) rotate(-5deg)`, "50px 46px", 700)
          : ease(`translate(${x * 0.45}px, ${y * 0.5}px) rotate(${x * 1.1}deg)`, "50px 56px")
      }
    >
      {children}
    </g>
  );
}

/** Lying down: the body spreads where it sat. */
function Torso({ pose, children }: { pose: PetPose; children: ReactNode }) {
  return <g style={ease(pose.asleep ? "scale(1.16, 0.74)" : "none", "50px 93px", 700)}>{children}</g>;
}

/** One ear, hinged at its root; `out` is which way it leans when it droops. */
function Ear({ pose, root, out, droop = 10, children }: {
  pose: PetPose;
  root: string;
  out: -1 | 1;
  droop?: number;
  children: ReactNode;
}) {
  const turn = pose.asleep ? out * droop : pose.perked ? out * -5 : 0;
  return <g style={ease(`rotate(${turn}deg)${pose.perked && !pose.asleep ? " scaleY(1.07)" : ""}`, root, 220)}>{children}</g>;
}

function Tail({ pose, root, children }: { pose: PetPose; root: string; children: ReactNode }) {
  const tail = pose.asleep ? "still" : pose.tail;
  return (
    <g
      style={{
        transformOrigin: root,
        animation:
          tail === "slow" ? "pet-tail 2.304s steps(4) infinite" : tail === "fast" ? "pet-tail 620ms ease-in-out infinite" : undefined,
      }}
    >
      {children}
    </g>
  );
}

/** Both eyes: open and following, smiling, or shut. */
function Eyes({ pose, cx, cy, rx, ry, iris, slit, ink = INK }: {
  pose: PetPose;
  /** half the distance between them */
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** the coloured part; without one the whole eye is dark */
  iris?: string;
  /** an upright pupil, as a cat's and a fox's are */
  slit?: boolean;
  ink?: string;
}) {
  const { x, y } = pose.look;
  return (
    <>
      {[50 - cx, 50 + cx].map((at) =>
        pose.eyes === "open" ? (
          <g key={at}>
            <ellipse cx={at} cy={cy} rx={rx} ry={ry} fill={iris ?? ink} />
            {iris && (
              <ellipse
                cx={at + x * 0.35}
                cy={cy + y * 0.4}
                // wide open when something has its attention
                rx={slit && !pose.perked ? rx * 0.42 : rx * 0.68}
                ry={ry * 0.82}
                fill={ink}
              />
            )}
            <circle cx={at + rx * 0.32 + x * 0.25} cy={cy - ry * 0.36 + y * 0.3} r={rx * 0.32} fill="#fff" />
            {iris && <ellipse cx={at} cy={cy} rx={rx} ry={ry} fill="none" stroke={ink} strokeWidth="1.1" />}
          </g>
        ) : (
          <path
            key={at}
            d={`M${at - rx} ${cy + (pose.eyes === "glad" ? 1.6 : 0)} q${rx} ${pose.eyes === "glad" ? -ry : ry * 0.7} ${rx * 2} 0`}
            fill="none"
            stroke={ink}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        ),
      )}
    </>
  );
}

/** The split lip under a nose, as an animal's is. */
function Lips({ pose, y, w, ink = INK }: { pose: PetPose; y: number; w: number; ink?: string }) {
  if (pose.mouth === "flat") return <path d={`M50 ${y - 2} v2 M${50 - w * 0.7} ${y} h${w * 1.4}`} {...line(ink)} />;
  const dip = pose.mouth === "glad" ? 3.4 : 2.1;
  return (
    <>
      {pose.mouth === "glad" && <path d={`M${50 - w * 0.5} ${y + 1.4} q${w * 0.5} 6 ${w} 0 Z`} fill="#e2607a" />}
      <path d={`M50 ${y - 2} v2 M${50 - w} ${y} q${w / 2} ${dip} ${w} 0 q${w / 2} ${dip} ${w} 0`} {...line(ink)} />
    </>
  );
}

const line = (stroke: string, strokeWidth = 1.4) =>
  ({ stroke, strokeWidth, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" }) as const;

/** Light fur needs an edge, or it is lost on a light tile. */
const edge = (c: Coat) => ({ stroke: c.shade, strokeWidth: 0.8, strokeLinejoin: "round" }) as const;

/** A mirror image about the middle of the board. */
const Flip = ({ children }: { children: ReactNode }) => <g transform="translate(100 0) scale(-1 1)">{children}</g>;

/** The same thing on both sides. */
const Both = ({ children }: { children: ReactNode }) => (
  <>
    {children}
    <Flip>{children}</Flip>
  </>
);

/* ---------------------------------------------------------------- the cat */

function Cat({ c, pose }: { c: Coat; pose: PetPose }) {
  const ear = (
    <>
      <path d="M27.5 31 C24 20 23.5 10 26 6.6 C27 5.2 28.6 5.4 30 6.3 C36 10 41.5 14.5 44.5 19.5 Z" fill={c.coat} />
      <path d="M30 26 C28 19 27.6 14 28.8 11.2 C33 13.6 36.6 17 38.8 20 Z" fill={c.inner} />
    </>
  );
  return (
    <>
      <Tail pose={pose} root="66px 88px">
        <path d="M63 88 C80 91 91 80 88 66 C86.5 59 81 56 78.5 59.5" {...line(c.coat, 8)} />
        {/* rings: the same line again, in dashes */}
        <path
          d="M63 88 C80 91 91 80 88 66 C86.5 59 81 56 78.5 59.5"
          fill="none"
          stroke={c.shade}
          strokeWidth="8"
          strokeDasharray="2.8 6.2"
          strokeDashoffset="-13"
        />
        <circle cx="78.9" cy="59.4" r="4" fill={c.shade} />
      </Tail>
      <Torso pose={pose}>
        <path d="M50 46 C62 48 70 62 71.5 77 C72.5 89 64 93.5 50 93.5 C36 93.5 27.5 89 28.5 77 C30 62 38 48 50 46 Z" fill={c.coat} />
        <Both>
          <path d="M31.4 69 q5 .6 8 3.4 M29.2 77 q5 0 8 2.6" {...line(c.shade, 2.6)} />
        </Both>
        <path d="M50 52 C58.5 55 61 67 57 79 H43 C39 67 41.5 55 50 52 Z" fill={c.light} />
        <Both>
          <path d="M41 74 C41 70 49.2 70 49.2 74 V90 H41 Z" fill={c.coat} />
          <path d="M49.6 75 V89" {...line(c.shade, 1.1)} />
          <ellipse cx="44.4" cy="90.6" rx="6.2" ry="3.9" fill={c.light} {...edge(c)} />
          <path d="M42.6 89.8 v2.6 M46.2 89.8 v2.6" {...line(c.shade, 1)} />
        </Both>
      </Torso>
      <Head pose={pose} rest={25}>
        <Ear pose={pose} root="36px 26px" out={-1}>{ear}</Ear>
        <Ear pose={pose} root="64px 26px" out={1}><Flip>{ear}</Flip></Ear>
        <path
          d="M50 16 C63 16 74 22 76.5 34 C79 47 68 57.5 50 57.5 C32 57.5 21 47 23.5 34 C26 22 37 16 50 16 Z"
          fill={c.coat}
        />
        {/* the tabby's M, and the stripes on its cheeks */}
        <path d="M50 17.6 v8 M43.6 18.4 q.4 4.4 2.2 7 M56.4 18.4 q-.4 4.4 -2.2 7" {...line(c.shade, 2.5)} />
        <Both>
          <path d="M24 39.5 q4.6 .2 7.4 1.8 M25.6 46 q4 -.8 6.8 0" {...line(c.shade, 2.2)} />
        </Both>
        <ellipse cx="44.8" cy="47.6" rx="7.2" ry="5.6" fill={c.light} />
        <ellipse cx="55.2" cy="47.6" rx="7.2" ry="5.6" fill={c.light} />
        <ellipse cx="50" cy="51.6" rx="5.4" ry="4" fill={c.light} />
        <Eyes pose={pose} cx={12} cy={36.4} rx={5.5} ry={5.9} iris={c.iris} slit />
        <path d="M47.2 42.9 q2.8 -1.2 5.6 0 q-.6 2.9 -2.8 3.5 q-2.2 -.6 -2.8 -3.5 Z" fill={c.nose} />
        <Lips pose={pose} y={48.6} w={5} />
        <Both>
          <path d="M35 46.4 L19 43.6 M35 48.8 L18.6 49.4 M35.6 51 L21 55" {...line("currentColor", 0.9)} opacity="0.45" />
        </Both>
      </Head>
    </>
  );
}

/* ------------------------------------------------------------- the rabbit */

function Bun({ c, pose }: { c: Coat; pose: PetPose }) {
  const ear = (
    <>
      <path d="M44.5 30 C36 24 31.5 10 33.6 3.4 C34.6 .6 38.4 .4 41 3.2 C46 8.8 48.6 20 48.4 29 Z" fill={c.coat} />
      <path d="M43.6 26 C38.4 20.6 35.6 11.4 36.6 6.4 C37.2 4.4 38.8 4.8 40 6.6 C43.2 11.2 45 19 45 25.4 Z" fill={c.inner} />
    </>
  );
  return (
    <>
      <Tail pose={{ ...pose, tail: pose.tail === "fast" ? "fast" : "still" }} root="68px 82px">
        {/* one puff: its outline first, then the same shapes over it */}
        {[c.shade, c.light].map((fill, i) => (
          <g key={fill} fill={fill}>
            {[[76, 80, 6.4], [80.4, 76.6, 4], [81, 82.6, 4.2], [76.4, 75, 3.8]].map(([x, y, r]) => (
              <circle key={`${x}`} cx={x} cy={y} r={r + (i ? 0 : 0.9)} />
            ))}
          </g>
        ))}
      </Tail>
      <Torso pose={pose}>
        <path d="M50 48 C64 48 74 62 74 77 C74 89 65 93.5 50 93.5 C35 93.5 26 89 26 77 C26 62 36 48 50 48 Z" fill={c.coat} />
        <path d="M50 56 C59 56 63.5 66 62.5 76 C61.8 85 57 90 50 90 C43 90 38.2 85 37.5 76 C36.5 66 41 56 50 56 Z" fill={c.light} />
        <Both>
          {/* the haunch, and the long hind foot it sits on */}
          <path d="M28 82 C27 73 36.4 70.4 39.6 77 C41.4 81 40.4 86 38 89" {...line(c.shade, 1.6)} />
          <path d="M20.6 91 C20.6 87.4 26 86.2 32 86.4 C38.6 86.6 42.6 88.4 42.6 91.2 C42.6 94 38 94.8 31.4 94.8 C25 94.8 20.6 94 20.6 91 Z" fill={c.coat} />
          <path d="M22.6 91.6 C23 89.6 26 89 29 89.2" {...line(c.shade, 1)} />
          <path d="M43.4 66 C42.4 72 43 78 45 81.4 C46.4 83.6 49.6 82.6 49.4 79.6 L49 68 Z" fill={c.coat} />
          <path d="M45 81.6 q2 1.4 4.2 -.6" {...line(c.shade, 1)} />
        </Both>
      </Torso>
      <Head pose={pose} rest={24}>
        <Ear pose={pose} root="44px 30px" out={-1} droop={46}>{ear}</Ear>
        <Ear pose={pose} root="56px 30px" out={1} droop={30}><Flip>{ear}</Flip></Ear>
        <path
          d="M50 25.5 C60.5 25.5 67.5 32.5 69 42 C71 52.5 62.5 60 50 60 C37.5 60 29 52.5 31 42 C32.5 32.5 39.5 25.5 50 25.5 Z"
          fill={c.coat}
        />
        <ellipse cx="45.2" cy="52" rx="6.8" ry="5.6" fill={c.light} />
        <ellipse cx="54.8" cy="52" rx="6.8" ry="5.6" fill={c.light} />
        <path d="M46.9 53.6 h6.2 v4.6 q0 1.4 -1.4 1.4 h-3.4 q-1.4 0 -1.4 -1.4 Z" fill="#fff" stroke={c.dark} strokeWidth="0.8" />
        <path d="M50 54 v5.4" {...line(c.dark, 0.8)} />
        {/* wide apart, as prey's are */}
        <Eyes pose={pose} cx={12.6} cy={42} rx={4.1} ry={4.9} />
        <path d="M47.4 47.4 q2.6 -1.4 5.2 0 q-.6 2.4 -2.6 3 q-2 -.6 -2.6 -3 Z" fill={c.nose} />
        <Lips pose={pose} y={52.6} w={4} />
        <Both>
          <ellipse cx="35.4" cy="50" rx="3.6" ry="2.3" fill={c.nose} opacity="0.4" />
          <path d="M39.6 51.4 L27 49.6 M39.8 53.4 L27.6 55" {...line("currentColor", 0.8)} opacity="0.35" />
        </Both>
      </Head>
    </>
  );
}

/* ---------------------------------------------------------------- the fox */

function Fox({ c, pose }: { c: Coat; pose: PetPose }) {
  const ear = (
    <>
      <path d="M26.5 31 C21.5 21 19.6 10.6 20.6 4.4 C20.9 2.6 22.6 2.4 24 3.4 C32 8.6 39.6 15 43.4 22 Z" fill={c.coat} />
      <path d="M28.8 27 C25.2 19.6 23.6 13 23.8 8.6 C29.6 12.6 34.8 17.4 37.4 21.4 Z" fill={c.inner} />
      <path d="M20.6 4.4 C20.9 2.6 22.6 2.4 24 3.4 C26.4 5 28.8 6.7 31 8.5 C27 8.6 23.4 9.8 20.8 12 C20.2 9 20.2 6.4 20.6 4.4 Z" fill={c.dark} />
    </>
  );
  return (
    <>
      <Tail pose={pose} root="64px 89px">
        <path
          d="M60 92.5 C76 96.5 93.5 88.5 95.5 71 C96.8 59.5 91 48.5 80.6 43.4 C82.6 51 80.4 57.6 75 64 C69.6 70.6 66 78 60 92.5 Z"
          fill={c.coat}
        />
        <path d="M67.4 88.6 C76 86 84.6 78 86 66" {...line(c.shade, 1.5)} />
        <path d="M80.6 43.4 C88.4 47.2 93.6 54.4 95.2 62.6 L90.4 60.4 L88.2 65.4 L84 60.2 L79.4 63.8 L78.6 59 C81.6 54 82.2 49.4 80.6 43.4 Z" fill={c.light} {...edge(c)} />
      </Tail>
      <Torso pose={pose}>
        <path d="M50 48 C60.5 52 67 66 68 79 C69 90 62 93.5 50 93.5 C38 93.5 31 90 32 79 C33 66 39.5 52 50 48 Z" fill={c.coat} />
        <Both>
          <path d="M35.2 90 C32.4 82 35.4 75.6 40.4 75.4" {...line(c.shade, 1.4)} />
        </Both>
        <path d="M50 52 C59 56 61.4 65 59.6 73 L56 71.4 L53.6 78.4 L50 73.6 L46.4 78.4 L44 71.4 L40.4 73 C38.6 65 41 56 50 52 Z" fill={c.light} />
        <Both>
          <path d="M41.4 76 C41.4 72 48.8 72 48.8 76 V90 H41.4 Z" fill={c.coat} />
          {/* black socks */}
          <path d="M41.4 81.6 L45.1 84 L48.8 81.6 V91 H41.4 Z" fill={c.dark} />
          <ellipse cx="44.6" cy="91" rx="5.8" ry="3.6" fill={c.dark} />
        </Both>
      </Torso>
      <Head pose={pose} rest={24}>
        <Ear pose={pose} root="34px 27px" out={-1} droop={16}>{ear}</Ear>
        <Ear pose={pose} root="66px 27px" out={1} droop={16}><Flip>{ear}</Flip></Ear>
        {/* broad across the cheeks, then down to a point */}
        <path
          d="M50 17.5 C61 17.5 70.4 22 74.4 31.6 C76.4 36.4 79 40.4 82 43.2 C77.6 44.6 74.4 45 71.6 44.8 C67 52 59.4 57.6 54 61.4 C51.6 63 48.4 63 46 61.4 C40.6 57.6 33 52 28.4 44.8 C25.6 45 22.4 44.6 18 43.2 C21 40.4 23.6 36.4 25.6 31.6 C29.6 22 39 17.5 50 17.5 Z"
          fill={c.coat}
        />
        <Both>
          <path
            d="M18 43.2 C20 41.4 21.8 39 23.4 36.2 C31 36 39.4 39.6 43.4 46 C45 48.8 46 52.4 47.6 55 L50 62.6 C48.6 62.6 47.2 62.2 46 61.4 C40.6 57.6 33 52 28.4 44.8 C25.6 45 22.4 44.6 18 43.2 Z"
            fill={c.light}
            {...edge(c)}
          />
          <path d="M34.2 27.6 q3.4 -2 6.6 -.8" {...line(c.shade, 1.8)} />
        </Both>
        <path d="M50 24 v6" {...line(c.shade, 1.8)} />
        <Eyes pose={pose} cx={11.6} cy={37.4} rx={4.3} ry={4.7} iris={c.iris} slit />
        {pose.eyes === "open" && (
          <Both>
            {/* a lid that slants down to the nose, and gives it the sly look */}
            <path d="M33 33.6 C36 31.2 40.6 32.4 43.4 36" {...line(c.nose, 1.9)} />
          </Both>
        )}
        <ellipse cx="50" cy="55" rx="3.9" ry="3" fill={c.nose} />
        <ellipse cx="51.2" cy="53.9" rx="1.1" ry="0.7" fill="#fff" opacity="0.6" />
        <Lips pose={pose} y={59.4} w={3.8} />
      </Head>
    </>
  );
}

/* --------------------------------------------------------------- the blob */

function Blob({ c, pose }: { c: Coat; pose: PetPose }) {
  const lean = pose.asleep ? 0 : pose.look.x;
  return (
    <g style={ease(pose.asleep ? "scale(1.14, 0.78)" : pose.perked ? "scale(0.97, 1.05)" : "none", "50px 93px", 420)}>
      {/* a drop that has landed; its tip leans the way it looks */}
      <path
        d={`M${50 + lean * 1.4} 18 C${54 + lean} 18 ${54.6 + lean * 0.6} 26 61 31.4 C76 36 86.4 50 86.4 67 C86.4 85 73 93.6 50 93.6 C27 93.6 13.6 85 13.6 67 C13.6 50 24 36 39 31.4 C${45.4 + lean * 0.6} 26 ${46 + lean} 18 ${50 + lean * 1.4} 18 Z`}
        fill={c.coat}
      />
      <path
        d="M13.7 64 C12.4 84.4 26 93.6 50 93.6 C74 93.6 87.6 84.4 86.3 64 C84 79 70 86 50 86 C30 86 16 79 13.7 64 Z"
        fill={c.shade}
        opacity="0.55"
      />
      <ellipse cx="50" cy="64" rx="26" ry="18" fill={c.inner} opacity="0.5" />
      <path d="M25 58 C27 49 33 42.6 41 39.4" {...line("#fff", 4.6)} opacity="0.75" />
      <circle cx="22.6" cy="66" r="2.6" fill="#fff" opacity="0.75" />
      <g fill={c.light} opacity="0.6">
        <circle cx="73" cy="54" r="2.8" />
        <circle cx="77.4" cy="64" r="1.7" />
        <circle cx="68" cy="46.6" r="1.5" />
        <circle cx="27.6" cy="79" r="2.1" />
      </g>
      <g style={ease(`translate(${pose.look.x * 0.9}px, ${pose.look.y * 0.7}px)`, "50px 64px")}>
        <Eyes pose={pose} cx={11.4} cy={62} rx={4.4} ry={5.8} />
        <Both>
          <ellipse cx="30.6" cy="70.4" rx="4.4" ry="2.6" fill="#ff8fa3" opacity="0.55" />
        </Both>
        {pose.mouth === "glad" ? (
          <path d="M44.6 69.4 q5.4 9 10.8 0 Z" fill="#c2415a" stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
        ) : (
          <path d={pose.mouth === "flat" ? "M46.4 71 h7.2" : "M46 69.8 q4 3.4 8 0"} {...line(INK, 2)} />
        )}
      </g>
    </g>
  );
}

const ART = { cat: Cat, bun: Bun, fox: Fox, blob: Blob } satisfies Record<Species, unknown>;

/** The drawing alone, for an svg with a 100 × 100 view box. */
export function PetArt({ species, hue, pose = STILL }: { species: Species; hue: number | null; pose?: PetPose }) {
  const Art = ART[species] ?? Cat;
  return <Art c={coatOf(species, hue)} pose={pose} />;
}
