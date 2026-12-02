import { useEffect } from "react";

import { useStore } from "@/stores/app-store";
import type { Theme } from "@/types";

export function isValidTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark" || value === "system";
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") {
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.classList.toggle("dark", dark);
  } else {
    root.classList.toggle("dark", theme === "dark");
  }
}

/**
 * Synchronizes `.dark` before React mounts so WebView2 never flashes light mode
 * when dark or system-dark mode is persisted.
 */
export function applyInitialTheme(storageKey: string) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as { state?: { settings?: { theme?: unknown } } };
      const theme = parsed?.state?.settings?.theme;
      if (isValidTheme(theme)) {
        applyTheme(theme);
        return;
      }
    }
  } catch {
    // Ignore corrupt localStorage; Zustand will recover on hydration.
  }
  applyTheme("system");
}

export function useTheme() {
  const theme = useStore((s) => s.settings.theme);
  const updateSettings = useStore((s) => s.updateSettings);

  useEffect(() => {
    applyTheme(theme);
    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = () => applyTheme("system");
      mq.addEventListener("change", handler);
      return () => mq.removeEventListener("change", handler);
    }
  }, [theme]);

  return {
    theme,
    setTheme: (t: Theme) => updateSettings({ theme: t }),
  };
}
