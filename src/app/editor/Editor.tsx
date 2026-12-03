import {
  ArrowUpRight, Check, ClipboardCopy, Crop, Grid2x2, Highlighter, LoaderCircle, Pencil, Redo2, Save, Square, Type,
  Undo2, X, ZoomIn, ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EDITOR_OPEN_EVT } from "@/shared/editor/open";
import { isTauri } from "@/shared/lib/env";
import { digits } from "@/shared/i18n/format";
import { getLang, isRtl } from "@/shared/i18n/locale";
import { between, bounds, drawOp, EMPTY, FONT, render, type Doc, type Op, type Rect, type Tool } from "./draw";
import { useT } from "./i18n";

const TOOLS = [
  { id: "pen", icon: Pencil, label: "Pen", key: "P" },
  { id: "arrow", icon: ArrowUpRight, label: "Arrow", key: "A" },
  { id: "box", icon: Square, label: "Box", key: "R" },
  { id: "text", icon: Type, label: "Text", key: "T" },
  { id: "mark", icon: Highlighter, label: "Highlight", key: "H" },
  { id: "blur", icon: Grid2x2, label: "Hide", key: "B" },
  { id: "crop", icon: Crop, label: "Crop", key: "C" },
] as const satisfies readonly { id: Tool; icon: typeof Pencil; label: string; key: string }[];

const COLOURS = ["#ef4444", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#a855f7", "#ffffff", "#000000"];
const WIDTHS = [3, 5, 9];

async function invoke<T>(cmd: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>) {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args, headers ? { headers } : undefined);
}

async function loadPicture(id: number): Promise<ImageBitmap> {
  if (isTauri()) {
    const raw = await invoke<ArrayBuffer>("shot_bytes", { id });
    return createImageBitmap(new Blob([raw], { type: "image/png" }));
  }
  // browser preview: something to draw on
  const c = document.createElement("canvas");
  c.width = 1280;
  c.height = 720;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f8fafc";
  g.fillRect(0, 0, 1280, 720);
  g.fillStyle = "#1e293b";
  g.font = "600 40px sans-serif";
  g.fillText("Quarterly report", 80, 120);
  g.font = "24px sans-serif";
  for (let i = 0; i < 8; i++) g.fillText(`Line ${i + 1}: some words to point at, ${1000 + i * 37}`, 80, 190 + i * 48);
  return createImageBitmap(c);
}

/** What to do once the unsaved drawing has been dealt with. */
type Leaving = { kind: "close" } | { kind: "open"; id: number };

export default function Editor() {
  const t = useT();
  const [id, setId] = useState(() => Number(new URLSearchParams(location.search).get("id")) || 0);
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [broken, setBroken] = useState(false);

  const [past, setPast] = useState<Doc[]>([]);
  const [doc, setDoc] = useState<Doc>(EMPTY);
  const [future, setFuture] = useState<Doc[]>([]);
  const [savedDoc, setSavedDoc] = useState<Doc>(EMPTY);
  const dirty = doc !== savedDoc;

  const [tool, setTool] = useState<Tool>("arrow");
  const [colour, setColour] = useState(COLOURS[0]);
  const [width, setWidth] = useState(WIDTHS[1]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [leaving, setLeaving] = useState<Leaving | null>(null);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 2600);
    return () => clearTimeout(timer);
  }, [note]);

  /* -------------------------------------------------------------- picture */
  useEffect(() => {
    let alive = true;
    setPicture(null);
    setBroken(false);
    setPast([]);
    setFuture([]);
    setDoc(EMPTY);
    setSavedDoc(EMPTY);
    loadPicture(id).then(
      (p) => alive && setPicture(p),
      () => alive && setBroken(true),
    );
    return () => {
      alive = false;
    };
  }, [id]);

  const change = useCallback(
    (next: Doc) => {
      setPast((p) => [...p, doc]);
      setFuture([]);
      setDoc(next);
    },
    [doc],
  );
  const undo = useCallback(() => {
    if (!past.length) return;
    setFuture((f) => [doc, ...f]);
    setDoc(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
  }, [past, doc]);
  const redo = useCallback(() => {
    if (!future.length) return;
    setPast((p) => [...p, doc]);
    setDoc(future[0]);
    setFuture((f) => f.slice(1));
  }, [future, doc]);

  /* --------------------------------------------------------- save and copy */
  const bytes = useCallback(async () => {
    if (!picture) throw new Error("no picture");
    const canvas = document.createElement("canvas");
    render(canvas, picture, doc);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
    if (!blob) throw new Error("no png");
    return new Uint8Array(await blob.arrayBuffer());
  }, [picture, doc]);

  const send = useCallback(
    async (cmd: "shot_save" | "shot_copy"): Promise<boolean> => {
      setBusy(true);
      try {
        const png = await bytes();
        if (isTauri()) await invoke(cmd, png, { "x-id": String(id) });
        if (cmd === "shot_save") setSavedDoc(doc);
        setNote({ text: cmd === "shot_save" ? t("Saved") : t("Copied") });
        return true;
      } catch (why) {
        setNote({ text: why === "gone" ? t("The file is gone, so it can’t be saved there") : t("That didn’t work"), bad: true });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [bytes, doc, id, t],
  );

  /* -------------------------------------------------------------- leaving */
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const leave = useCallback(async (to: Leaving) => {
    setLeaving(null);
    if (to.kind === "open") return setId(to.id);
    if (!isTauri()) return;
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().destroy();
  }, []);
  const ask = useCallback(
    (to: Leaving) => {
      if (dirtyRef.current) setLeaving(to);
      else void leave(to);
    },
    [leave],
  );
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    const off: (() => void)[] = [];
    void (async () => {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const { listen } = await import("@tauri-apps/api/event");
      const un = await Promise.all([
        getCurrentWindow().onCloseRequested((e) => {
          e.preventDefault();
          ask({ kind: "close" });
        }),
        listen<number>(EDITOR_OPEN_EVT, (e) => ask({ kind: "open", id: e.payload })),
      ]);
      if (alive) off.push(...un);
      else un.forEach((f) => f());
    })();
    return () => {
      alive = false;
      off.forEach((f) => f());
    };
  }, [ask]);

  /* ------------------------------------------------------------- keyboard */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      // by position rather than letter, so they work whatever the layout
      if (e.ctrlKey || e.metaKey) {
        if (e.code === "KeyZ") (e.shiftKey ? redo : undo)();
        else if (e.code === "KeyY") redo();
        else if (e.code === "KeyS") void send("shot_save");
        else if (e.code === "KeyC") void send("shot_copy");
        else return;
        e.preventDefault();
        return;
      }
      const hit = TOOLS.find((x) => e.code === `Key${x.key}`);
      if (hit) setTool(hit.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, send]);

  return (
    <div className="flex h-full flex-col bg-ink-900 text-ink-100" dir={isRtl(getLang()) ? "rtl" : "ltr"}>
      <header className="editor-bar">
        <div className="flex gap-0.5" role="toolbar" aria-label={t("Tools")}>
          {TOOLS.map(({ id: k, icon: I, label, key }) => (
            <button
              key={k}
              className="editor-btn"
              aria-pressed={tool === k}
              title={`${t(label)} (${key})`}
              aria-label={t(label)}
              onClick={() => setTool(k)}
            >
              <I size={16} />
            </button>
          ))}
        </div>
        <i className="editor-sep" />
        <div className="flex items-center gap-1" role="radiogroup" aria-label={t("Colour")}>
          {COLOURS.map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={colour === c}
              aria-label={c}
              className="editor-swatch"
              style={{ background: c }}
              onClick={() => setColour(c)}
            />
          ))}
          <label className="editor-swatch editor-any" title={t("Another colour")}>
            <input type="color" value={colour} aria-label={t("Another colour")} onChange={(e) => setColour(e.target.value)} />
          </label>
        </div>
        <i className="editor-sep" />
        <div className="flex gap-0.5" role="radiogroup" aria-label={t("Thickness")}>
          {WIDTHS.map((w) => (
            <button key={w} role="radio" aria-checked={width === w} aria-label={digits(w)} className="editor-btn" onClick={() => setWidth(w)}>
              <i className="block rounded-full bg-current" style={{ width: w + 3, height: w + 3 }} />
            </button>
          ))}
        </div>
        <span className="flex-1" />
        {note && <span className={`text-[12px] ${note.bad ? "text-[#f3a6a0]" : "text-ink-300"}`}>{note.text}</span>}
        <Plain label={t("Undo")} hint="Ctrl+Z" disabled={!past.length} onClick={undo}>
          <Undo2 size={16} className="rtl:-scale-x-100" />
        </Plain>
        <Plain label={t("Redo")} hint="Ctrl+Y" disabled={!future.length} onClick={redo}>
          <Redo2 size={16} className="rtl:-scale-x-100" />
        </Plain>
        <i className="editor-sep" />
        <button className="editor-do" disabled={!picture || busy} title="Ctrl+C" onClick={() => void send("shot_copy")}>
          <ClipboardCopy size={14} /> {t("Copy")}
        </button>
        <button className="editor-do is-main" disabled={!picture || busy || !dirty} title="Ctrl+S" onClick={() => void send("shot_save")}>
          {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />} {t("Save")}
        </button>
      </header>

      {leaving && (
        <div role="alertdialog" aria-label={t("Unsaved changes")} className="editor-ask">
          <span className="flex-1">{t("What you drew hasn’t been saved.")}</span>
          <button className="editor-do" onClick={() => setLeaving(null)}>
            {t("Keep editing")}
          </button>
          <button className="editor-do" onClick={() => void leave(leaving)}>
            {t("Don’t save")}
          </button>
          <button
            className="editor-do is-main"
            onClick={async () => {
              if (await send("shot_save")) void leave(leaving);
            }}
          >
            {t("Save")}
          </button>
        </div>
      )}

      {picture ? (
        <Board picture={picture} doc={doc} tool={tool} colour={colour} width={width} change={change} />
      ) : (
        <div className="grid flex-1 place-items-center text-[13px] text-ink-400">
          {broken ? t("The file is gone") : <LoaderCircle size={20} className="animate-spin" />}
        </div>
      )}
    </div>
  );
}

function Plain({ label, hint, disabled, onClick, children }: {
  label: string;
  hint: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button className="editor-btn" title={`${label} (${hint})`} aria-label={label} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

/* ---------------------------------------------------------------- board */

function Board({ picture, doc, tool, colour, width, change }: {
  picture: ImageBitmap;
  doc: Doc;
  tool: Tool;
  colour: string;
  width: number;
  change: (d: Doc) => void;
}) {
  const t = useT();
  const view = bounds(doc, picture.width, picture.height);
  // lines drawn on a big picture are as thick as they look on a small one
  const unit = Math.max(1, Math.max(picture.width, picture.height) / 1600);
  const line = width * unit;
  const size = (14 + width * 3) * unit;

  /* the finished layer, drawn again only when the document changes */
  const done = useMemo(() => document.createElement("canvas"), []);
  const shown = useRef<HTMLCanvasElement>(null);
  const live = useRef<Op | null>(null);
  const [crop, setCrop] = useState<Rect | null>(null);
  const [typing, setTyping] = useState<{ at: [number, number]; text: string } | null>(null);

  const paint = useCallback(() => {
    const el = shown.current;
    if (!el) return;
    const c = el.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, el.width, el.height);
    c.drawImage(done, 0, 0);
    if (live.current) {
      c.translate(-view.x, -view.y);
      drawOp(c, picture, live.current);
    }
  }, [done, picture, view.x, view.y]);

  useLayoutEffect(() => {
    render(done, picture, doc);
    const el = shown.current;
    if (el && (el.width !== done.width || el.height !== done.height)) {
      el.width = done.width;
      el.height = done.height;
    }
    paint();
  }, [done, picture, doc, paint]);

  /* how big it is on screen: fitted, or a zoom of its own */
  const room = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ w: 800, h: 600 });
  const [zoom, setZoom] = useState<number | null>(null);
  useEffect(() => {
    const el = room.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSpace({ w: el.clientWidth - 48, h: el.clientHeight - 48 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fit = Math.min(1, space.w / view.w, space.h / view.h);
  const scale = zoom ?? Math.max(0.02, fit);
  const step = (by: number) => setZoom(Math.min(4, Math.max(0.1, scale * by)));

  useEffect(() => {
    if (tool !== "crop") setCrop(null);
  }, [tool]);
  useEffect(() => setCrop(null), [doc]);

  const applyCrop = useCallback(() => {
    if (crop && crop.w > 3 && crop.h > 3) change({ ...doc, crop });
    setCrop(null);
  }, [crop, doc, change]);
  useEffect(() => {
    if (!crop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") applyCrop();
      if (e.key === "Escape") setCrop(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [crop, applyCrop]);

  /* ------------------------------------------------------------- pointer */
  const from = useRef<[number, number] | null>(null);
  const at = (e: React.PointerEvent): [number, number] => {
    const r = shown.current!.getBoundingClientRect();
    return [view.x + (e.clientX - r.left) / scale, view.y + (e.clientY - r.top) / scale];
  };

  const commitText = () => {
    if (!typing) return;
    const text = typing.text.trimEnd();
    setTyping(null);
    if (!text.trim()) return;
    // by its first letter that has a direction
    const strong = /[\p{Script=Arabic}\p{Script=Hebrew}]|[\p{Script=Latin}]/u.exec(text)?.[0] ?? "";
    const rtl = /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(strong);
    change({ ...doc, ops: [...doc.ops, { kind: "text", at: typing.at, text, colour, size, rtl }] });
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const p = at(e);
    if (tool === "text") {
      // a click elsewhere finishes the text being typed; the next one starts another
      if (typing) return commitText();
      e.preventDefault();
      setTyping({ at: p, text: "" });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    from.current = p;
    if (tool === "pen" || tool === "mark") {
      live.current = { kind: tool, points: [p], colour, width: line };
      paint();
    }
    if (tool === "crop") setCrop(null);
  };

  const onMove = (e: React.PointerEvent) => {
    const a = from.current;
    if (!a) return;
    const p = at(e);
    const r = between(a, p, picture.width, picture.height);
    switch (tool) {
      case "pen":
      case "mark": {
        const op = live.current;
        if (op?.kind !== "pen" && op?.kind !== "mark") return;
        // the pointer reports more often than the page draws
        const more = e.nativeEvent.getCoalescedEvents?.() ?? [];
        if (more.length) {
          const box = shown.current!.getBoundingClientRect();
          for (const m of more) op.points.push([view.x + (m.clientX - box.left) / scale, view.y + (m.clientY - box.top) / scale]);
        } else op.points.push(p);
        // held straight with Shift, the way a ruler would
        if (e.shiftKey) op.points = [op.points[0], [p[0], tool === "mark" ? op.points[0][1] : p[1]]];
        break;
      }
      case "arrow":
        live.current = { kind: "arrow", from: a, to: e.shiftKey ? straight(a, p) : p, colour, width: line };
        break;
      case "box":
        live.current = { kind: "box", rect: r, colour, width: line };
        break;
      case "blur":
        live.current = { kind: "blur", rect: r };
        break;
      case "crop": {
        const b = between([r.x, r.y], [r.x + r.w, r.y + r.h], picture.width, picture.height);
        setCrop(inside(b, view));
        return;
      }
    }
    paint();
  };

  const onUp = () => {
    from.current = null;
    const op = live.current;
    live.current = null;
    if (!op) return;
    const real =
      op.kind === "box" || op.kind === "blur"
        ? op.rect.w > 2 && op.rect.h > 2
        : op.kind === "arrow"
          ? Math.hypot(op.to[0] - op.from[0], op.to[1] - op.from[1]) > 4
          : true;
    if (real) change({ ...doc, ops: [...doc.ops, op] });
    else paint();
  };

  const place = (r: Rect) => ({
    left: (r.x - view.x) * scale,
    top: (r.y - view.y) * scale,
    width: r.w * scale,
    height: r.h * scale,
  });

  return (
    <>
      <div
        ref={room}
        dir="ltr"
        className="editor-room"
        onWheel={(e) => {
          if (e.ctrlKey) step(e.deltaY < 0 ? 1.15 : 1 / 1.15);
        }}
      >
        <div className="relative m-auto shrink-0" style={{ width: view.w * scale, height: view.h * scale }}>
          <canvas
            ref={shown}
            className="editor-canvas"
            style={{ cursor: tool === "text" ? "text" : "crosshair", imageRendering: scale > 1 ? "pixelated" : "auto" }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          />
          {crop && (
            <>
              <div className="editor-crop" style={place(crop)} />
              <div className="editor-crop-do" style={{ left: place(crop).left, top: place(crop).top + place(crop).height + 8 }}>
                <span className="tabular-nums">{digits(`${crop.w}×${crop.h}`)}</span>
                <button aria-label={t("Crop")} title={t("Crop")} onClick={applyCrop}>
                  <Check size={14} />
                </button>
                <button aria-label={t("Cancel")} title={t("Cancel")} onClick={() => setCrop(null)}>
                  <X size={14} />
                </button>
              </div>
            </>
          )}
          {typing && (
            <textarea
              autoFocus
              dir="auto"
              rows={Math.max(1, typing.text.split("\n").length)}
              cols={Math.max(6, ...typing.text.split("\n").map((l) => l.length + 2))}
              value={typing.text}
              className="editor-text"
              style={{
                left: (typing.at[0] - view.x) * scale,
                top: (typing.at[1] - view.y) * scale,
                color: colour,
                font: `600 ${size * scale}px/1.25 ${FONT}`,
              }}
              onChange={(e) => setTyping({ ...typing, text: e.target.value })}
              onBlur={commitText}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  commitText();
                }
                if (e.key === "Escape") setTyping(null);
              }}
            />
          )}
        </div>
      </div>
      <footer className="editor-foot">
        <span dir="ltr" className="tabular-nums">{digits(`${view.w}×${view.h}`)}</span>
        <span className="flex-1" />
        <button className="editor-btn" aria-label={t("Smaller")} title={t("Smaller")} onClick={() => step(1 / 1.25)}>
          <ZoomOut size={14} />
        </button>
        <button className="editor-btn w-14 text-[11px] tabular-nums" title={t("Fit to the window")} onClick={() => setZoom(zoom === null ? 1 : null)}>
          {digits(`${Math.round(scale * 100)}%`)}
        </button>
        <button className="editor-btn" aria-label={t("Bigger")} title={t("Bigger")} onClick={() => step(1.25)}>
          <ZoomIn size={14} />
        </button>
      </footer>
    </>
  );
}

/** The nearest of the eight directions. */
function straight(a: [number, number], b: [number, number]): [number, number] {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const turn = Math.PI / 4;
  const angle = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / turn) * turn;
  return [a[0] + Math.cos(angle) * length, a[1] + Math.sin(angle) * length];
}

const inside = (r: Rect, v: Rect): Rect => {
  const x = Math.max(r.x, v.x);
  const y = Math.max(r.y, v.y);
  return { x, y, w: Math.max(0, Math.min(r.x + r.w, v.x + v.w) - x), h: Math.max(0, Math.min(r.y + r.h, v.y + v.h) - y) };
};
