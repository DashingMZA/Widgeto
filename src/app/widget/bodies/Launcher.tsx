import { Folder, FileText } from "lucide-react";
import { Pad } from "../ui";
import { useWidgetConfig } from "../prefs";
import { launch, type LaunchItem } from "@/shared/ipc/commands";
import { useLaunchIcon, targetKind } from "@/shared/lib/useLaunchIcon";
import { bySize, isLg, isSm } from "../lib/scale";
import type { SizeKey } from "@/shared/types/widget";
import type { WidgetBodyProps } from "./props";
import { useT } from "../i18n";

/** First letter of the name, for a target with no icon of its own. */
function monogram(name: string) {
  return Array.from(name.trim())[0]?.toUpperCase() ?? "•";
}

function Tile({ item, size }: { item: LaunchItem; size: SizeKey }) {
  const icon = useLaunchIcon(item.url);
  const kind = targetKind(item.url);
  const px = bySize(size, 22, 28, 30);
  const labelled = isLg(size);

  return (
    <button
      data-nodrag
      title={item.name}
      onClick={() => void launch(item.url).catch(() => {})}
      className="group flex min-h-0 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl
                 bg-white/8 px-1 transition-[background-color,transform] duration-150
                 hover:bg-white/16 active:scale-95"
      style={{ aspectRatio: isSm(size) ? "1.5 / 1" : "1 / 1" }}
    >
      <span className="grid place-items-center" style={{ width: px, height: px }}>
        {icon ? (
          <img
            src={icon}
            alt=""
            width={px}
            height={px}
            draggable={false}
            className="rounded-[6px] object-contain transition-transform duration-150 group-hover:scale-105"
          />
        ) : kind === "folder" ? (
          <Folder size={px * 0.8} strokeWidth={1.8} />
        ) : kind === "file" ? (
          <FileText size={px * 0.8} strokeWidth={1.8} />
        ) : (
          <span
            className="grid h-full w-full place-items-center rounded-[8px] bg-white/12 font-bold"
            style={{ fontSize: px * 0.5 }}
          >
            {monogram(item.name)}
          </span>
        )}
      </span>
      {labelled && (
        <span dir="auto" className="dim w-full truncate text-center text-[9.5px] font-medium leading-tight">
          {item.name}
        </span>
      )}
    </button>
  );
}

export default function LauncherWidget({ size }: WidgetBodyProps) {
  const t = useT();
  const { links } = useWidgetConfig("launcher");
  const count = bySize(size, 4, 6, 9);
  const cols = isSm(size) ? 2 : 3;
  const shown = links.slice(0, count);

  return (
    <Pad size={size} className="justify-between">
      <div className="text-[12.5px] font-bold tracking-tight">{t("Launch")}</div>

      {shown.length === 0 ? (
        <div className="dim flex flex-1 items-center text-[11px] font-medium">
          {t("Add sites or apps in this widget’s settings.")}
        </div>
      ) : (
        <div
          className="grid flex-1 content-center gap-2"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {shown.map((l, i) => (
            <Tile key={`${l.url}-${i}`} item={l} size={size} />
          ))}
        </div>
      )}
    </Pad>
  );
}
