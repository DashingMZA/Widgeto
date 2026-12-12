import { useSyncExternalStore } from "react";
import { isSeen, onSeen } from "@/shared/lib/seen";

/**
 * Whether anybody can see this widget.
 *
 * Widget windows are never minimised: they sit pinned to the desktop, under
 * whatever is being worked in. While something covers one completely there is
 * no point animating it or asking for news nobody can read.
 */
export function usePageVisible(): boolean {
  return useSyncExternalStore(onSeen, isSeen);
}
