import { invoke } from "@tauri-apps/api/core";

/** True inside the Tauri webview; false in a plain browser (`bun run dev`). */
export const isTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function resetWindowState(): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>("reset_window_state");
}
