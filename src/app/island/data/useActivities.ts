import { useCallback, useEffect, useRef, useState } from "react";

export type ActivityIcon =
  | "track" | "charging" | "unplugged" | "battery" | "focus" | "break" | "note"
  | "mic" | "camera" | "caps" | "update" | "copy" | "radio" | "text"
  | "shot" | "video" | "voice" | "colour" | "micoff"
  // sent from outside: `widgeto notify`
  | "info" | "running" | "done" | "failed"
  // Bluetooth devices
  | "headphones" | "speaker" | "keyboard" | "mouse" | "gamepad" | "phone" | "bluetooth"
  // reminders and the Focus tab's own timers
  | "reminder" | "alarm"
  // a countdown whose day has come
  | "nowruz" | "birthday" | "date";

/** A button on a pop-out. */
export interface ActivityAction {
  icon: "text" | "edit" | "folder" | "open" | "palette" | "mic" | "snooze" | "check";
  label: string;
  run: () => void;
}

export interface Activity {
  id: number;
  icon: ActivityIcon;
  title: string;
  subtitle?: string;
  /** short value on the right, e.g. "64%" */
  trailing?: string;
  /** colour for the icon and trailing value */
  tone?: string;
  /** track activities show the cover, screenshots the picture */
  art?: string | null;
  /** a colour to show in place of the icon */
  swatch?: string;
  /** buttons in place of the value on the right; only the first shows its name */
  actions?: ActivityAction[];
  /** how long it stays up; defaults to a few seconds */
  ms?: number;
  /**
   * Waits for as long as it takes rather than going stale: a reminder that
   * comes due while the island is tucked or open still has to be seen.
   */
  sticky?: boolean;
  /** no tick on the right when there is nothing else there */
  quiet?: boolean;
  /** 0–100, drawn as a bar under the text */
  progress?: number;
  /**
   * Pop-outs with the same key are one pop-out: a newer one replaces one still
   * waiting, and updates the one on show in place. Defaults to the icon.
   */
  key?: string;
  at: number;
}

const SHOW_MS = 3600;
/** a pop-out that waited longer than this is stale news; drop it */
const STALE_MS = 9000;
/** Up this long, a pop-out counts as seen. */
const SEEN_MS = 1500;

/**
 * The island's "live activities": brief pop-outs queued one at a time. While
 * the island is open under the pointer they wait, and if they wait too long
 * they are dropped — the expanded view is already showing the same thing.
 * One with a button stays up for as long as the pointer is on it.
 */
export function useActivities(
  paused: boolean,
  hover: boolean,
  /**
   * What holds back sticky pop-outs (reminders, finished timers). Narrower than
   * `paused`: a tucked island still has to say it is time, or a reminder set
   * while it is tucked would never be seen.
   */
  stickyPaused: boolean = paused,
) {
  const holdsBack = useCallback((a: Activity) => (a.sticky ? stickyPaused : paused), [paused, stickyPaused]);
  const [queue, setQueue] = useState<Activity[]>([]);
  const [current, setCurrent] = useState<Activity | null>(null);
  const seq = useRef(0);

  const currentRef = useRef(current);
  currentRef.current = current;
  const push = useCallback((a: Omit<Activity, "id" | "at">) => {
    const key = a.key ?? a.icon;
    const on = currentRef.current;
    // the same one is already up (a progress update): change it where it is,
    // keeping its id so it doesn't fade out and back in, and give it its full
    // time again
    if (a.key && on && (on.key ?? on.icon) === key) {
      setCurrent({ ...a, id: on.id, at: Date.now() });
      return;
    }
    const next = { ...a, id: ++seq.current, at: Date.now() };
    // a newer pop-out of the same kind replaces one still waiting
    setQueue((q) => [...q.filter((x) => (x.key ?? x.icon) !== key), next]);
  }, []);

  // promote the next one that may show now
  useEffect(() => {
    if (current || !queue.length) return;
    const fresh = queue.filter((a) => a.sticky || Date.now() - a.at < STALE_MS);
    const i = fresh.findIndex((a) => !holdsBack(a));
    if (i < 0) {
      // nothing may show yet; only clear out what has gone stale meanwhile
      if (fresh.length !== queue.length) setQueue(fresh);
      return;
    }
    setQueue(fresh.filter((_, j) => j !== i));
    setCurrent(fresh[i]);
  }, [current, queue, holdsBack]);

  // when the one on show went up, to tell "never seen" from "seen, then the island opened"
  const shownAt = useRef(0);
  useEffect(() => {
    if (current) shownAt.current = Date.now();
  }, [current?.id]);

  // and retire it
  const held = hover && !!current?.actions;
  useEffect(() => {
    if (!current) return;
    if (holdsBack(current)) {
      // a sticky one pushed aside before anyone could read it goes back to
      // the front of the line; one that was up a while has been seen
      if (current.sticky && Date.now() - shownAt.current < SEEN_MS) {
        setQueue((q) => [current, ...q.filter((x) => x.id !== current.id)]);
      }
      setCurrent(null);
      return;
    }
    if (held) return;
    const t = setTimeout(() => setCurrent(null), current.ms ?? SHOW_MS);
    return () => clearTimeout(t);
  }, [current, holdsBack, held]);

  /**
   * Fills in a pop-out that is up or still waiting, by its key; if it has
   * already gone, the news is dropped rather than shown on its own.
   */
  const refresh = useCallback((a: Omit<Activity, "id" | "at"> & { key: string }) => {
    const on = currentRef.current;
    if (on && on.key === a.key) {
      // the time it is up is not reset: this is detail, not news
      setCurrent({ ...a, id: on.id, at: on.at });
      return;
    }
    setQueue((q) => q.map((x) => (x.key === a.key ? { ...a, id: x.id, at: x.at } : x)));
  }, []);

  const dismiss = useCallback(() => setCurrent(null), []);
  return { current, push, refresh, dismiss };
}
