import { invoke } from "@tauri-apps/api/core";

export const isDevBuild = import.meta.env.DEV;

/** True inside the Tauri webview; false in a plain browser (`bun run dev`). */
export const isTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function supportsInAppUpdates(): Promise<boolean> {
  if (!isTauri()) return false;
  return invoke<boolean>("supports_in_app_updates").catch(() => false);
}

export async function getCacheSize(): Promise<number | null> {
  return isTauri() ? invoke<number | null>("cache_size") : null;
}

export function clearCache(): Promise<void> {
  return invoke<void>("clear_cache");
}

export async function resetWindowState(): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>("reset_window_state");
}

/** Sync the custom maximize button's physical client rect with the Win32
 * Snap Layout hit-test overlay (no-op on non-Windows hosts and plain browsers). */
export async function setMaximizeButtonRect(rect: {
  left: number;
  top: number;
  right: number;
  bottom: number;
}): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>("set_maximize_button_rect", { rect }).catch(() => {});
}
