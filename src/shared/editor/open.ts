import { isTauri } from "@/shared/lib/env";

export const EDITOR_LABEL = "editor";

/** anyone -> editor: open this screenshot instead (payload: its id) */
export const EDITOR_OPEN_EVT = "editor:open";

/** Open a screenshot in the editor: one window, which the next one reuses. */
export async function openEditor(id: number) {
  if (!isTauri()) return;
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const there = await WebviewWindow.getByLabel(EDITOR_LABEL);
  if (there) {
    const { emitTo } = await import("@tauri-apps/api/event");
    await emitTo(EDITOR_LABEL, EDITOR_OPEN_EVT, id);
    await there.show();
    await there.unminimize();
    await there.setFocus();
    return;
  }
  new WebviewWindow(EDITOR_LABEL, {
    url: `editor.html?id=${id}`,
    title: "Widgeto",
    width: 1080,
    height: 720,
    minWidth: 640,
    minHeight: 420,
    center: true,
    focus: true,
    backgroundColor: "#101014",
  });
}
