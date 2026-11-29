import { useEffect, useRef, useState } from "react";

/**
 * True once the pointer has stayed on the tile for `delayMs`, and until it has
 * been gone for `graceMs`.
 *
 * The corner controls used to appear the moment the pointer arrived, landing
 * on top of whatever the widget had in that corner just as the user reached
 * for it. Waiting for the pointer to settle keeps them out of the way of a
 * quick click, and the grace period rides out the stray `mouseleave` Windows
 * fires when a press activates the window — the controls act on press, so
 * the click itself has already happened by then.
 */
export function useHoverIntent(delayMs = 1000, graceMs = 300) {
  const [shown, setShown] = useState(false);
  const arm = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leave = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inside = useRef(false);

  useEffect(
    () => () => {
      clearTimeout(arm.current);
      clearTimeout(leave.current);
    },
    [],
  );

  const enter = () => {
    clearTimeout(leave.current);
    leave.current = undefined;
    if (inside.current) return;
    inside.current = true;
    clearTimeout(arm.current);
    arm.current = setTimeout(() => setShown(true), delayMs);
  };

  const exit = () => {
    clearTimeout(arm.current);
    clearTimeout(leave.current);
    leave.current = setTimeout(() => {
      inside.current = false;
      setShown(false);
    }, graceMs);
  };

  /** hide at once, without waiting — a drag started, say */
  const reset = () => {
    clearTimeout(arm.current);
    clearTimeout(leave.current);
    inside.current = false;
    setShown(false);
  };

  return {
    shown,
    reset,
    handlers: {
      onMouseEnter: enter,
      // movement after a stray leave means the pointer never really left
      onMouseMove: enter,
      onMouseLeave: exit,
    },
  };
}
