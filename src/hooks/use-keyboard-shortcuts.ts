import { useEffect } from "react";

import { isTauri } from "@/lib/tauri";
import { useStore } from "@/stores/app-store";

/** Global shortcuts. Dialog inputs own their keystrokes; Base UI dialogs close on Escape themselves. */
export function useKeyboardShortcuts() {
  useEffect(() => {
    const prodDesktop = isTauri() && !import.meta.env.DEV;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (
        prodDesktop &&
        (event.key === "F3" ||
          event.key === "F5" ||
          event.key === "F12" ||
          (mod &&
            !event.altKey &&
            (key === "f" ||
              key === "g" ||
              key === "r" ||
              key === "s" ||
              key === "p" ||
              key === "u")) ||
          (mod && event.shiftKey && !event.altKey && (key === "i" || key === "j")))
      ) {
        event.preventDefault();
        return;
      }

      if (
        !mod ||
        event.altKey ||
        event.shiftKey ||
        event.key !== "," ||
        document.querySelector(
          '[role="dialog"][aria-modal="true"]:not([data-closed]), [role="alertdialog"]:not([data-closed])',
        )
      ) {
        return;
      }
      event.preventDefault();
      useStore.getState().setSettingsOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
