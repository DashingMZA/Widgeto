import { useRef, useState } from "react";
import { AppWindow, FileText, Folder, FolderOpen, Globe, GripVertical, Plus, X } from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import type { LaunchItem } from "@/shared/ipc/commands";
import { normaliseLaunchTarget } from "@/shared/lib/launchTarget";
import { targetKind, useLaunchIcon } from "@/shared/lib/useLaunchIcon";
import { cn } from "@/app/manager/ui";
import { useT, digits } from "@/app/manager/i18n";
import { AppPicker } from "./AppPicker";

const APPS_FOLDER = /^shell:appsfolder\\/i;

function RowIcon({ url }: { url: string }) {
  const src = useLaunchIcon(url);
  if (src) return <img src={src} alt="" width={18} height={18} draggable={false} className="object-contain" />;
  const kind = targetKind(url);
  const Glyph = kind === "web" ? Globe : kind === "folder" ? Folder : kind === "file" ? FileText : AppWindow;
  return <Glyph size={14} className="text-ink-400" />;
}

/** What to show under the name: the address for a site, "App" for an installed one. */
function describe(url: string, appLabel: string) {
  if (APPS_FOLDER.test(url)) return appLabel;
  return url;
}

function Row({
  id,
  item,
  position,
  onRename,
  onRemove,
}: {
  id: string;
  item: LaunchItem;
  /** 1-based, shown when the order means something */
  position: number | null;
  onRename: (name: string) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "group relative flex items-center gap-2 rounded-lg border px-1.5 py-1.5",
        isDragging
          ? "z-10 border-white/15 bg-ink-800 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.8)]"
          : "border-white/6 bg-white/2",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        title={t("Drag to reorder")}
        aria-label={t("Drag to reorder")}
        className={cn(
          "grid h-7 w-4 shrink-0 touch-none place-items-center rounded text-ink-600 outline-none",
          "transition-colors hover:text-ink-200 focus-visible:text-white focus-visible:ring-1 focus-visible:ring-white/30",
          isDragging ? "cursor-grabbing text-ink-200" : "cursor-grab",
        )}
      >
        <GripVertical size={13} />
      </button>
      {position !== null && (
        <span className="w-3.5 shrink-0 text-center text-[10.5px] font-semibold tabular-nums text-ink-500">
          {digits(position)}
        </span>
      )}
      <span className="grid size-5 shrink-0 place-items-center">
        <RowIcon url={item.url} />
      </span>
      <div className="min-w-0 flex-1">
        <input
          dir="auto"
          aria-label={t("Name")}
          className="w-full truncate rounded bg-transparent text-start text-[11.5px] font-medium
                     text-ink-100 outline-none focus:bg-white/5"
          value={item.name}
          onChange={(e) => onRename(e.target.value)}
          onBlur={(e) => {
            // an emptied name falls back to what it would have been called
            if (!e.target.value.trim()) onRename(normaliseLaunchTarget(item.url, "")?.name ?? item.url);
          }}
        />
        <div dir="ltr" className="truncate text-start text-[10px] text-ink-500" title={item.url}>
          {describe(item.url, t("Installed app"))}
        </div>
      </div>
      <button
        title={t("Remove")}
        onClick={onRemove}
        className="grid size-5 shrink-0 place-items-center rounded text-ink-500 opacity-60 transition-[opacity,color,background-color]
                   group-hover:opacity-100 hover:bg-red-500/15 hover:text-red-300"
      >
        <X size={12} />
      </button>
    </div>
  );
}

/**
 * An ordered list of things to open — installed apps, sites, files, folders —
 * with an app picker, a file browser and a free-form box for anything else.
 * Shared by Quick Launch and the startup apps, where the order is the order
 * they open in. Rows are reordered by dragging their handle, or from the
 * keyboard: focus the handle, Space to lift, arrows to move, Space to drop.
 */
export function LaunchList({
  items,
  onChange,
  numbered = false,
  empty,
}: {
  items: LaunchItem[];
  onChange: (items: LaunchItem[]) => void;
  /** show each row's position, for lists where the order means something */
  numbered?: boolean;
  empty: string;
}) {
  const t = useT();
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");

  // Sorting needs an id that follows a row as it moves, and the items carry
  // none. Ids hang off the item objects themselves: a move keeps the objects,
  // and a rename hands its id on to the renamed copy, so a row being typed in
  // never remounts and loses focus.
  const ids = useRef(new WeakMap<LaunchItem, string>());
  const seq = useRef(0);
  const idOf = (it: LaunchItem) => {
    let id = ids.current.get(it);
    if (!id) {
      id = `row-${++seq.current}`;
      ids.current.set(it, id);
    }
    return id;
  };
  const rowIds = items.map(idOf);

  const sensors = useSensors(
    // a few pixels of travel before a drag starts, so a click on the handle is just a click
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = rowIds.indexOf(String(active.id));
    const to = rowIds.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onChange(arrayMove(items, from, to));
  };

  const rename = (i: number, value: string) => {
    const prev = items[i];
    const next = { ...prev, name: value };
    ids.current.set(next, idOf(prev));
    onChange(items.map((it, n) => (n === i ? next : it)));
  };

  const addTyped = () => {
    const target = normaliseLaunchTarget(url, name);
    if (!target) return;
    onChange([...items, target]);
    setName("");
    setUrl("");
  };

  const browse = async () => {
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const picked = await open({
        multiple: true,
        filters: [
          { name: t("Programs"), extensions: ["exe", "lnk", "bat", "cmd", "msc"] },
          { name: t("All files"), extensions: ["*"] },
        ],
      });
      if (!picked) return;
      const list = (Array.isArray(picked) ? picked : [picked])
        .map((p) => normaliseLaunchTarget(p, ""))
        .filter((x): x is LaunchItem => x !== null);
      onChange([...items, ...list]);
    } catch {
      /* the file dialog is only available in the desktop app */
    }
  };

  return (
    <div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        onDragEnd={onDragEnd}
      >
        <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
          <div className="mb-2 space-y-1">
            {items.map((l, i) => (
              <Row
                key={rowIds[i]}
                id={rowIds[i]}
                item={l}
                position={numbered ? i + 1 : null}
                onRename={(v) => rename(i, v)}
                onRemove={() => onChange(items.filter((_, n) => n !== i))}
              />
            ))}
            {items.length === 0 && <div className="px-1 py-2 text-[11px] text-ink-500">{empty}</div>}
          </div>
        </SortableContext>
      </DndContext>

      <div className="mb-1.5 flex items-center gap-1.5">
        <button className="btn h-7 px-2.5 text-[12px]" onClick={() => setPicking(true)}>
          <AppWindow size={13} /> {t("Add apps")}
        </button>
        <button className="btn h-7 px-2.5 text-[12px]" onClick={() => void browse()}>
          <FolderOpen size={13} /> {t("Browse…")}
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <input
          dir="auto"
          className="field h-7 w-24 text-[12px]"
          placeholder={t("Name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addTyped()}
        />
        <input
          dir="ltr"
          className="field h-7 min-w-0 flex-1 text-[12px]"
          placeholder={t("figma.com or C:\\App\\app.exe")}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addTyped()}
        />
        <button className="btn h-7 px-2" onClick={addTyped} title={t("Add shortcut")}>
          <Plus size={13} />
        </button>
      </div>

      <AppPicker
        open={picking}
        onOpenChange={setPicking}
        existing={items}
        onAdd={(apps) => onChange([...items, ...apps])}
      />
    </div>
  );
}
