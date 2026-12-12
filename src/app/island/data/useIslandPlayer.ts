import { useCallback, useEffect, useState } from "react";
import { usePlayer } from "@/shared/player/usePlayer";
import { artUrl, positionAt, type PlayerCmd } from "@/shared/player/protocol";
import { vividColour } from "@/shared/media/colour";

/**
 * Widgeto's own music player as the island sees it: the manager's player
 * state, a way to drive it, the cover and its colour ready to show.
 */
export function useIslandPlayer() {
  const { state, send: tell } = usePlayer();
  // a seek shows at once, until the player answers with a state stamped after it;
  // without this the bar springs back to the old spot for a moment
  const [asked, setAsked] = useState<{ sec: number; at: number; id: number | undefined } | null>(null);
  const id = state.current?.id;
  const send = useCallback(
    (cmd: PlayerCmd) => {
      if (cmd.type === "seek") setAsked({ sec: cmd.sec, at: Date.now(), id });
      tell(cmd);
    },
    [tell, id],
  );
  const art = artUrl(state.current?.art);
  const [tint, setTint] = useState<string | null>(null);
  useEffect(() => {
    if (!art) return setTint(null);
    let gone = false;
    void vividColour(art).then((c) => !gone && setTint(c));
    return () => {
      gone = true;
    };
  }, [art]);
  const at = useCallback(
    (now: number) => {
      const held = asked && asked.id === state.current?.id && state.at < asked.at;
      return positionAt(held ? { ...state, positionSec: asked.sec, at: asked.at } : state, now);
    },
    [state, asked],
  );
  return { state, send, art, tint, on: state.playing, positionAt: at };
}

export type PlayerRemote = ReturnType<typeof useIslandPlayer>;
