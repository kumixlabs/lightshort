import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { isValidTheme } from "@/hooks/use-theme";
import { getDefaultVideoDir, writeAppConfig } from "@/lib/commands";
import { DEFAULT_OPTS } from "@/lib/compositor";
import { isTauri } from "@/lib/tauri";
import type {
  AppSettings,
  ComposeOptions,
  Locale,
  PanelKey,
  QueueProgress,
  VideoItem,
} from "@/types";

export const STORAGE_KEY = "lightshort-settings";

export function isValidLocale(value: unknown): value is Locale {
  return value === "en" || value === "id";
}

export function detectLocale(): Locale {
  if (typeof navigator === "undefined" || !navigator.language) return "en";
  return navigator.language.toLowerCase().startsWith("id") ? "id" : "en";
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  locale: detectLocale(),
};

const persistentAppStorage = {
  getItem: (name: string): string | null => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string): void => {
    try {
      localStorage.setItem(name, value);
    } catch {}
    if (isTauri()) {
      writeAppConfig(value).catch((err) => {
        console.warn("[lightshort] failed to write app config to disk:", err);
      });
    }
  },
  removeItem: (name: string): void => {
    try {
      localStorage.removeItem(name);
    } catch {}
    if (isTauri()) {
      writeAppConfig("{}").catch(() => {});
    }
  },
};

interface AppState {
  // Video lists
  lists: Record<PanelKey, VideoItem[]>;
  comboIdx: number;
  outDir: string;
  opts: ComposeOptions;

  // Queue & Progress
  queue: QueueProgress | null;
  failures: string[];
  doneMsg: string;
  error: string;

  // Settings
  settings: AppSettings;
  settingsOpen: boolean;

  // Updater
  /** Newer release found by `checkForUpdates`. */
  updateAvailable: string | null;
  updateProgress: { received: number; total: number | null } | null;
  /** Download finished; the user restarts from the header or Settings. */
  updatePendingRestart: boolean;
  updateError: string | null;

  // Actions
  updateOpts: (patch: Partial<ComposeOptions>) => void;
  resetOpts: () => void;
  resetOutDir: () => void;
  setOutDir: (outDir: string) => void;
  setComboIdx: (comboIdx: number | ((prev: number) => number)) => void;
  addVideos: (key: PanelKey, items: VideoItem[]) => void;
  removeVideo: (key: PanelKey, index: number) => void;
  setQueue: (
    queue: QueueProgress | null | ((prev: QueueProgress | null) => QueueProgress | null),
  ) => void;
  setFailures: (failures: string[]) => void;
  setDoneMsg: (doneMsg: string) => void;
  setError: (error: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  setSettingsOpen: (open: boolean) => void;
  /** Checks GitHub Releases once per launch; true when a newer release exists. */
  checkForUpdates: () => Promise<boolean>;
  /** Downloads the release in the background; sets `updatePendingRestart` when ready. */
  downloadUpdate: () => Promise<void>;
  /** Installs the downloaded release and relaunches. Never interrupts a running render. */
  installUpdate: () => Promise<void>;
}

// Updater handles stay outside the store: `Update` is a class instance with
// methods, not serializable UI state.
let stagedUpdate: Update | null = null;
let stagedDownloaded = false;
let updaterInFlight = false;

function setStagedUpdate(next: Update | null, downloaded: boolean) {
  if (stagedUpdate && stagedUpdate !== next) {
    void stagedUpdate.close().catch(() => {});
  }
  stagedUpdate = next;
  stagedDownloaded = downloaded;
}

function formatError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function ensureDownloaded(set: (partial: Partial<AppState>) => void): Promise<Update | null> {
  let update = stagedUpdate;
  if (!update) {
    const found = await check();
    if (!found?.available) {
      setStagedUpdate(null, false);
      set({ updateAvailable: null, updatePendingRestart: false });
      return null;
    }
    update = found;
    setStagedUpdate(found, false);
  }
  set({ updateAvailable: update.version });
  if (!stagedDownloaded) {
    set({ updateProgress: { received: 0, total: null } });
    let received = 0;
    let total: number | null = null;
    // Download separately: on Windows `downloadAndInstall()` launches the
    // NSIS installer and exits the process immediately.
    await update.download((event) => {
      if (event.event === "Started") total = event.data.contentLength ?? null;
      if (event.event === "Progress") received += event.data.chunkLength;
      set({ updateProgress: { received, total } });
    });
    stagedDownloaded = true;
    set({ updatePendingRestart: true });
  }
  set({ updateProgress: null });
  return update;
}

/**
 * Validates persisted (localStorage) and on-disk config before it enters the
 * store: keys added in newer versions keep their defaults, and unknown
 * theme, locale, or corrupt entries cannot crash the UI.
 */
export function hydrate(persisted: unknown, current: AppState): AppState {
  const p =
    typeof persisted === "object" && persisted !== null ? (persisted as Partial<AppState>) : {};
  const rawOpts = typeof p.opts === "object" && p.opts !== null ? p.opts : {};
  const rawSettings =
    typeof p.settings === "object" && p.settings !== null
      ? (p.settings as Partial<Record<keyof AppSettings, unknown>>)
      : {};
  return {
    ...current,
    outDir: typeof p.outDir === "string" ? p.outDir : current.outDir,
    opts: { ...current.opts, ...rawOpts },
    settings: {
      theme: isValidTheme(rawSettings.theme) ? rawSettings.theme : current.settings.theme,
      locale: isValidLocale(rawSettings.locale) ? rawSettings.locale : current.settings.locale,
    },
  };
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      lists: { main: [], cta: [], reaction: [] },
      comboIdx: 0,
      outDir: "",
      opts: DEFAULT_OPTS,
      queue: null,
      failures: [],
      doneMsg: "",
      error: "",
      settings: DEFAULT_SETTINGS,
      settingsOpen: false,
      updateAvailable: null,
      updateProgress: null,
      updatePendingRestart: false,
      updateError: null,

      updateOpts: (patch) => set((s) => ({ opts: { ...s.opts, ...patch } })),
      resetOpts: () => set((s) => ({ opts: { ...DEFAULT_OPTS, mode: s.opts.mode } })),
      resetOutDir: () => {
        getDefaultVideoDir().then((dir) => {
          if (dir) set({ outDir: dir });
        });
      },
      setOutDir: (outDir) => set({ outDir }),
      setComboIdx: (updater) =>
        set((s) => ({
          comboIdx: typeof updater === "function" ? updater(s.comboIdx) : updater,
        })),
      addVideos: (key, items) =>
        set((s) => ({
          lists: { ...s.lists, [key]: [...s.lists[key], ...items] },
          comboIdx: 0,
        })),
      removeVideo: (key, index) =>
        set((s) => ({
          lists: { ...s.lists, [key]: s.lists[key].filter((_, i) => i !== index) },
          comboIdx: 0,
        })),
      setQueue: (updater) =>
        set((s) => ({
          queue: typeof updater === "function" ? updater(s.queue) : updater,
        })),
      setFailures: (failures) => set({ failures }),
      setDoneMsg: (doneMsg) => set({ doneMsg }),
      setError: (error) => set({ error }),
      updateSettings: (patch) =>
        set((s) => ({
          settings: { ...s.settings, ...patch },
        })),
      setSettingsOpen: (open) => set({ settingsOpen: open }),

      checkForUpdates: async () => {
        if (!isTauri()) return false;
        // Already resolved this launch: skip the duplicate network check.
        if (stagedUpdate && get().updateAvailable) return true;
        const update = await check();
        if (!update?.available) {
          setStagedUpdate(null, false);
          set({ updateAvailable: null, updatePendingRestart: false });
          return false;
        }
        setStagedUpdate(update, false);
        set({ updateAvailable: update.version, updateError: null });
        return true;
      },

      downloadUpdate: async () => {
        if (!isTauri() || updaterInFlight) return;
        updaterInFlight = true;
        try {
          set({ updateError: null });
          await ensureDownloaded(set);
        } catch (e) {
          if (!stagedDownloaded) setStagedUpdate(null, false);
          set({ updateProgress: null, updateError: formatError(e) });
        } finally {
          updaterInFlight = false;
        }
      },

      installUpdate: async () => {
        // Installing exits the process on Windows, which would kill the FFmpeg render.
        if (!isTauri() || updaterInFlight || get().queue) return;
        updaterInFlight = true;
        try {
          set({ updateError: null });
          const update = await ensureDownloaded(set);
          if (!update) return;
          await update.install();
          await relaunch();
        } catch (e) {
          if (!stagedDownloaded) setStagedUpdate(null, false);
          set({ updateProgress: null, updateError: formatError(e) });
        } finally {
          updaterInFlight = false;
        }
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => persistentAppStorage),
      partialize: (s) => ({
        settings: s.settings,
        opts: s.opts,
        outDir: s.outDir,
      }),
      merge: hydrate,
    },
  ),
);
