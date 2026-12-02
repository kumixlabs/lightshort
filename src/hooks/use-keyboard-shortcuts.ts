import { useEffect } from "react";

import { useStore } from "@/stores/app-store";

/** Global shortcuts. Dialog inputs own their keystrokes; Base UI dialogs close on Escape themselves. */
export function useKeyboardShortcuts() {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        useStore.getState().setSettingsOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
}
