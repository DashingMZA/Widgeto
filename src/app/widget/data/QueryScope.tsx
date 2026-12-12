import type { ReactNode } from "react";
import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import { isSeen, onSeen } from "@/shared/lib/seen";
import { makeQueryClient } from "./queryClient";

const client = makeQueryClient();

// nothing is polled for a tile that is covered; back in view, whatever has
// gone old in the meantime is asked for at once rather than at its next turn
focusManager.setEventListener((focus) => {
  focus(isSeen());
  return onSeen(() => {
    focus(isSeen());
    if (isSeen()) void client.refetchQueries({ type: "active", stale: true });
  });
});

/**
 * Loaded on demand, so the six widgets that never fetch anything do not pay
 * for a query client or the library behind it.
 */
export default function QueryScope({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
