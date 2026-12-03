/** What can be drawn on a screenshot, and how. Coordinates are the picture's own pixels. */

export type Tool = "pen" | "mark" | "arrow" | "box" | "text" | "blur" | "crop";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Op =
  | { kind: "pen" | "mark"; points: [number, number][]; colour: string; width: number }
  | { kind: "arrow"; from: [number, number]; to: [number, number]; colour: string; width: number }
  | { kind: "box"; rect: Rect; colour: string; width: number }
  | { kind: "text"; at: [number, number]; text: string; colour: string; size: number; rtl: boolean }
  | { kind: "blur"; rect: Rect };

/** Everything done to a picture; undo goes from one of these to the one before. */
export interface Doc {
  ops: Op[];
  crop: Rect | null;
}

export const EMPTY: Doc = { ops: [], crop: null };

export const FONT = '"Vazirmatn Persian", "Inter var", Inter, "Segoe UI", sans-serif';

/** A rectangle from two corners, inside the picture. */
export function between(a: [number, number], b: [number, number], w: number, h: number): Rect {
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  const x0 = Math.round(clamp(Math.min(a[0], b[0]), w));
  const y0 = Math.round(clamp(Math.min(a[1], b[1]), h));
  const x1 = Math.round(clamp(Math.max(a[0], b[0]), w));
  const y1 = Math.round(clamp(Math.max(a[1], b[1]), h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export const bounds = (doc: Doc, w: number, h: number): Rect => doc.crop ?? { x: 0, y: 0, w, h };

/** A freehand line, rounded through the middles of its segments. */
function trace(c: CanvasRenderingContext2D, points: [number, number][]) {
  c.beginPath();
  c.moveTo(points[0][0], points[0][1]);
  if (points.length === 1) c.lineTo(points[0][0] + 0.01, points[0][1]);
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    c.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  if (points.length > 1) c.lineTo(...points[points.length - 1]);
  c.stroke();
}

/** Coarse blocks, so what was under them cannot be read back. */
function pixelate(c: CanvasRenderingContext2D, picture: CanvasImageSource, r: Rect) {
  if (r.w < 1 || r.h < 1) return;
  const cell = Math.max(8, Math.round(Math.max(r.w, r.h) / 24));
  const w = Math.max(1, Math.ceil(r.w / cell));
  const h = Math.max(1, Math.ceil(r.h / cell));
  const small = document.createElement("canvas");
  small.width = w;
  small.height = h;
  const s = small.getContext("2d")!;
  s.imageSmoothingEnabled = true;
  s.imageSmoothingQuality = "high";
  // from the picture itself rather than what is drawn on it: an arrow over a
  // hidden name must not bring any of the name back
  s.drawImage(picture, r.x, r.y, r.w, r.h, 0, 0, w, h);
  c.save();
  c.imageSmoothingEnabled = false;
  c.drawImage(small, 0, 0, w, h, r.x, r.y, r.w, r.h);
  c.restore();
}

export function drawOp(c: CanvasRenderingContext2D, picture: CanvasImageSource, op: Op) {
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  switch (op.kind) {
    case "pen":
      c.strokeStyle = op.colour;
      c.lineWidth = op.width;
      trace(c, op.points);
      break;
    case "mark":
      c.strokeStyle = op.colour;
      c.globalAlpha = 0.4;
      c.globalCompositeOperation = "multiply";
      c.lineCap = "butt";
      c.lineWidth = op.width * 5;
      trace(c, op.points);
      break;
    case "arrow": {
      const [x0, y0] = op.from;
      const [x1, y1] = op.to;
      const angle = Math.atan2(y1 - y0, x1 - x0);
      const length = Math.hypot(x1 - x0, y1 - y0);
      const head = Math.min(op.width * 4.5, length);
      c.strokeStyle = c.fillStyle = op.colour;
      c.lineWidth = op.width;
      c.beginPath();
      c.moveTo(x0, y0);
      // the line ends inside the head, not past its point
      c.lineTo(x1 - Math.cos(angle) * head * 0.7, y1 - Math.sin(angle) * head * 0.7);
      c.stroke();
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x1 - Math.cos(angle - 0.45) * head, y1 - Math.sin(angle - 0.45) * head);
      c.lineTo(x1 - Math.cos(angle + 0.45) * head, y1 - Math.sin(angle + 0.45) * head);
      c.closePath();
      c.fill();
      break;
    }
    case "box":
      c.strokeStyle = op.colour;
      c.lineWidth = op.width;
      c.strokeRect(op.rect.x, op.rect.y, op.rect.w, op.rect.h);
      break;
    case "text":
      c.fillStyle = op.colour;
      c.font = `600 ${op.size}px ${FONT}`;
      c.textBaseline = "top";
      c.direction = op.rtl ? "rtl" : "ltr";
      c.textAlign = op.rtl ? "right" : "left";
      op.text.split("\n").forEach((l, i) => c.fillText(l, op.at[0], op.at[1] + i * op.size * 1.25));
      break;
    case "blur":
      pixelate(c, picture, op.rect);
      break;
  }
  c.restore();
}

/** The picture with everything on it, cropped. */
export function render(canvas: HTMLCanvasElement, picture: ImageBitmap, doc: Doc) {
  const b = bounds(doc, picture.width, picture.height);
  // setting the size also clears it
  canvas.width = b.w;
  canvas.height = b.h;
  const c = canvas.getContext("2d")!;
  c.translate(-b.x, -b.y);
  c.drawImage(picture, 0, 0);
  // what is hidden stays hidden: the rest goes on top of it, in order
  for (const op of doc.ops) if (op.kind === "blur") drawOp(c, picture, op);
  for (const op of doc.ops) if (op.kind !== "blur") drawOp(c, picture, op);
  c.setTransform(1, 0, 0, 1, 0, 0);
}
