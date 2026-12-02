import { IconTile } from "@/app/manager/ui";
import { TABS, type TabId } from "./tabs";

/** A page's icon in its own colour, the same in the sidebar and at the top of the page. */
export function PageIcon({ id, size, vivid }: { id: TabId; size?: number; vivid?: boolean }) {
  const { icon, tone } = TABS.find((x) => x.id === id)!;
  return <IconTile icon={icon} tone={tone} size={size} vivid={vivid} />;
}
