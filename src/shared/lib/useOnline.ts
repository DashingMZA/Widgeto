import { useSyncExternalStore } from "react";

const subscribe = (changed: () => void) => {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
};

/** Whether this PC has a network at all. A network with no way out still counts. */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine);
