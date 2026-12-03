import { useCallback, useRef, useState } from "react";
import {
  openCapture, pauseRec, pickColours, revealCapture, shotText, startRec, stopRec, takeShot,
  type Mic, type RecSaved, type ShotTaken,
} from "@/shared/ipc/capture";
import type { CaptureOptions } from "@/shared/types/settings";
import { openEditor } from "@/shared/editor/open";
import { getLang, isRtl } from "@/shared/i18n/locale";
import { fmtNumber } from "@/shared/i18n/format";
import { digits, t } from "../i18n";
import { mmss } from "../lib/format";
import { addPick } from "./colours";
import { useRecording } from "./useRecording";
import { SAMPLE_SHOT } from "./sample";
import type { Activity } from "./useActivities";

type Pop = Omit<Activity, "id" | "at">;

export type CaptureView = "home" | "colour" | "recent";

/** Long enough to reach a button. */
const ACTION_MS = 7000;
const GOOD = "#34d399";
const TROUBLE = "#fbbf24";
export const REC_TONE = "#f87171";

const trouble = (title: string, subtitle: string): Pop => ({
  icon: "shot",
  title,
  subtitle,
  tone: TROUBLE,
  trailing: "!",
});

/** Why there is no picture or recording, by the word the native side uses. */
function explain(why: unknown): Pop {
  switch (why) {
    case "no-mic":
      return trouble(t("No microphone"), t("Plug one in, or allow it in Windows privacy settings"));
    case "folder":
      return trouble(t("Couldn’t save it"), t("Check the folder in Settings → Capture"));
    case "busy":
      return trouble(t("Already recording"), t("Stop that one first"));
    case "no-language":
      return trouble(t("No language to read in"), t("Add one in Windows Settings → Language"));
    case "empty":
      return trouble(t("No text found"), t("Try a larger or sharper area"));
    case "gone":
      return trouble(t("The file is gone"), t("It was moved or deleted"));
    default:
      return trouble(t("That didn’t work"), t("Try once more"));
  }
}

/** Everything the Capture tab and its shortcuts do. */
export function useCapture({ live, options, mic, fold, unfold, push, open }: {
  live: boolean;
  options: CaptureOptions;
  mic: Mic | undefined;
  /** get the open panel out of the picture */
  fold: () => Promise<void>;
  unfold: () => void;
  push: (a: Pop) => void;
  /** open the island on the Capture tab */
  open: (view: CaptureView) => void;
}) {
  const [delay, setDelay] = useState(0);
  const opt = useRef(options);
  opt.current = options;
  const muted = useRef(false);
  muted.current = !!mic?.muted;

  const showShot = useCallback(
    (s: ShotTaken) => {
      const readIt = async () => {
        try {
          const found = live ? await shotText(s.id) : { preview: "Meet at the corner café at 6", count: 28 };
          push({
            icon: "text",
            title: found.preview,
            subtitle: found.count > 90 ? t("Text copied · {n} characters", { n: fmtNumber(found.count) }) : t("Text copied"),
            tone: GOOD,
          });
        } catch (why) {
          push(explain(why));
        }
      };
      push({
        icon: "shot",
        art: s.thumb,
        title: digits(`${s.w}×${s.h}`),
        subtitle: s.copied ? t("Screenshot copied and saved") : t("Screenshot saved"),
        tone: "#38bdf8",
        ms: ACTION_MS,
        actions: [
          { icon: "edit", label: t("Edit"), run: () => void openEditor(s.id) },
          { icon: "folder", label: t("Show in folder"), run: () => void revealCapture(s.id).catch((w) => push(explain(w))) },
          { icon: "text", label: t("Copy text"), run: () => void readIt() },
        ],
      });
    },
    [live, push],
  );

  const shot = useCallback(
    async (what: "area" | "screen", fromPanel: boolean, wait = 0) => {
      if (fromPanel) await fold();
      try {
        const taken = live
          ? await takeShot({
              what,
              delay: wait,
              hideIsland: opt.current.captureHideIsland,
              folder: opt.current.shotFolder || null,
              hint: t("Drag an area, or click a window · Enter takes the whole screen · Esc cancels"),
              rtl: isRtl(getLang()),
            })
          : SAMPLE_SHOT;
        if (taken) showShot(taken);
      } catch (why) {
        push(explain(why));
      } finally {
        unfold();
      }
    },
    [live, fold, unfold, push, showShot],
  );

  const colour = useCallback(
    async (fromPanel: boolean) => {
      if (fromPanel) await fold();
      try {
        const hint = t("Click to pick · Shift+click to pick more · arrow keys nudge · Esc cancels");
        const got = live
          ? await pickColours(hint, isRtl(getLang()), opt.current.captureHideIsland)
          : ["#3b82f6"];
        if (!got?.length) return;
        got.forEach(addPick);
        const last = got[got.length - 1];
        push({
          icon: "colour",
          swatch: last,
          title: last.toUpperCase(),
          subtitle: got.length > 1 ? t("{n} colours picked, the last one copied", { n: got.length }) : t("Colour copied"),
          ms: ACTION_MS,
          actions: [{ icon: "palette", label: t("Palette"), run: () => open("colour") }],
        });
      } catch (why) {
        push(explain(why));
      } finally {
        unfold();
      }
    },
    [live, fold, unfold, push, open],
  );

  const onSaved = useCallback(
    (c: RecSaved) => {
      push({
        icon: c.kind === "voice" ? "voice" : "video",
        title: c.name,
        subtitle:
          c.cut === "gone"
            ? t("What was being recorded is gone, so it ended there")
            : c.cut
              ? t("It had to end early, and was saved")
              : t("Saved · {time}", { time: mmss(c.secs) }),
        tone: c.cut ? TROUBLE : GOOD,
        ms: ACTION_MS,
        actions: [
          { icon: "open", label: t("Open"), run: () => void openCapture(c.id).catch((w) => push(explain(w))) },
          { icon: "folder", label: t("Show in folder"), run: () => void revealCapture(c.id).catch((w) => push(explain(w))) },
        ],
      });
    },
    [push],
  );
  const onFailed = useCallback((why: string) => push(explain(why)), [push]);
  const rec = useRecording(live, { saved: onSaved, failed: onFailed });
  const active = useRef(false);
  active.current = rec.active;
  const setRec = rec.set;

  const start = useCallback(
    async (what: "screen" | "voice", place: "area" | "screen", fromPanel: boolean) => {
      const o = opt.current;
      if (fromPanel && what === "screen") await fold();
      try {
        const begun = live
          ? await startRec({
              what,
              place,
              fps: o.recFps,
              quality: o.recQuality,
              cursor: o.recCursor,
              mic: what === "voice" || o.recMic,
              micId: o.recMicId,
              system: what === "voice" ? o.voiceSystem : o.recSystem,
              format: o.voiceFormat,
              countdown: what === "screen" && o.recCountdown ? 3 : 0,
              hideIsland: o.captureHideIsland,
              folder: (what === "screen" ? o.videoFolder : o.voiceFolder) || null,
              hint: t("Drag an area, or click a window to record it · Enter records the whole screen · Esc cancels"),
              rtl: isRtl(getLang()),
            })
          : true;
        if (!begun) return;
        if (!live) setRec({ what, state: "recording", left: 0, elapsedMs: 0, mic: true, system: o.recSystem });
        // a whole recording of nothing would be found out too late
        if ((what === "voice" || o.recMic) && muted.current) {
          push({
            icon: "micoff",
            title: t("The microphone is muted"),
            subtitle: t("The recording will have no voice"),
            tone: TROUBLE,
            trailing: "!",
          });
        }
      } catch (why) {
        push(explain(why));
      } finally {
        unfold();
      }
    },
    [live, fold, unfold, push, setRec],
  );

  const stop = useCallback(() => {
    if (live) void stopRec().catch(() => {});
    else setRec({ what: null, state: "idle", left: 0, elapsedMs: 0, mic: false, system: false });
  }, [live, setRec]);

  const pause = useCallback(() => {
    if (live) void pauseRec().catch(() => {});
  }, [live]);

  /** one shortcut starts it and stops it */
  const toggle = useCallback(
    (what: "screen" | "voice", place: "area" | "screen", fromPanel: boolean) =>
      active.current ? stop() : void start(what, place, fromPanel),
    [start, stop],
  );

  return { rec, shot, colour, toggle, stop, pause, delay, setDelay };
}

export type CaptureCtl = ReturnType<typeof useCapture>;
