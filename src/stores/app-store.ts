import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { isValidTheme } from "@/hooks/use-theme";
import { getDefaultVideoDir, writeAppConfig } from "@/lib/commands";
import { DEFAULT_OPTS } from "@/lib/compositor";
import { isTauri, supportsInAppUpdates } from "@/lib/tauri";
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

let diskConfigTimer: ReturnType<typeof setTimeout> | undefined;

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
      if (diskConfigTimer) clearTimeout(diskConfigTimer);
      diskConfigTimer = setTimeout(() => {
        diskConfigTimer = undefined;
        writeAppConfig(value).catch((err) => {
          console.warn("[lightshort] failed to write app config to disk:", err);
        });
      }, 250);
    }
  },
  removeItem: (name: string): void => {
    try {
      localStorage.removeItem(name);
    } catch {}
    if (isTauri()) {
      if (diskConfigTimer) {
        clearTimeout(diskConfigTimer);
        diskConfigTimer = undefined;
      }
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
  /** Last app version the post-update toast was acknowledged for; `null` until initialized on first run. */
  lastNotifiedVersion: string | null;

  // Updater
  /** Newer release found by `checkForUpdates`. */
  updateAvailable: string | null;
  updateProgress: { received: number; total: number | null } | null;
  /** Download finished; the user restarts from the header or Settings. */
  updatePendingRestart: boolean;
  /** True when the current platform/package does not support in-app updates (e.g. non-AppImage Linux or `.portable` Windows). */
  updateUnsupported: boolean;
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
  setLastNotifiedVersion: (version: string | null) => void;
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
let checking: Promise<boolean> | null = null;
const UPDATE_CHECK_TIMEOUT_MS = 15_000;

function setStagedUpdate(next: Update | null, downloaded: boolean) {
  if (stagedUpdate && stagedUpdate !== next) {
    void stagedUpdate.close?.()?.catch(() => {});
  }
  stagedUpdate = next;
  stagedDownloaded = downloaded;
}

function formatError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function ensureDownloaded(set: (partial: Partial<AppState>) => void): Promise<Update | null> {
  if (import.meta.env.DEV) return null;
  if (!(await useStore.getState().checkForUpdates())) return null;
  const update = stagedUpdate;
  if (!update) return null;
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

function sanitizeOpts(raw: unknown, fallback: ComposeOptions): ComposeOptions {
  if (typeof raw !== "object" || raw === null) return fallback;
  const o = raw as Partial<Record<keyof ComposeOptions, unknown>>;
  return {
    mode: o.mode === "reaction" || o.mode === "satisfying" ? o.mode : fallback.mode,
    pipScale:
      typeof o.pipScale === "number" &&
      Number.isFinite(o.pipScale) &&
      o.pipScale > 0 &&
      o.pipScale <= 1
        ? o.pipScale
        : fallback.pipScale,
    margin:
      typeof o.margin === "number" && Number.isFinite(o.margin) && o.margin >= 0
        ? o.margin
        : fallback.margin,
    color:
      typeof o.color === "string" && /^0x[0-9A-Fa-f]{6}$/.test(o.color) ? o.color : fallback.color,
    similarity:
      typeof o.similarity === "number" && Number.isFinite(o.similarity) && o.similarity >= 0
        ? o.similarity
        : fallback.similarity,
    blend:
      typeof o.blend === "number" && Number.isFinite(o.blend) && o.blend >= 0
        ? o.blend
        : fallback.blend,
    blur:
      typeof o.blur === "number" && Number.isFinite(o.blur) && o.blur > 0 ? o.blur : fallback.blur,
  };
}

/**
 * Validates persisted (localStorage) and on-disk config before it enters the
 * store: keys added in newer versions keep their defaults, and unknown
 * theme, locale, or corrupt entries cannot crash the UI.
 */
export function hydrate(persisted: unknown, current: AppState): AppState {
  const p =
    typeof persisted === "object" && persisted !== null ? (persisted as Partial<AppState>) : {};
  const rawSettings =
    typeof p.settings === "object" && p.settings !== null
      ? (p.settings as Partial<Record<keyof AppSettings, unknown>>)
      : {};
  const lastNotifiedVersion =
    typeof p.lastNotifiedVersion === "string" || p.lastNotifiedVersion === null
      ? p.lastNotifiedVersion
      : current.lastNotifiedVersion;
  return {
    ...current,
    lastNotifiedVersion,
    outDir: typeof p.outDir === "string" ? p.outDir : current.outDir,
    opts: sanitizeOpts(p.opts, current.opts),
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
      lastNotifiedVersion: null,
      updateAvailable: null,
      updateProgress: null,
      updatePendingRestart: false,
      updateUnsupported: false,
      updateError: null,

      updateOpts: (patch) => set((s) => ({ opts: { ...s.opts, ...patch } })),
      resetOpts: () => set((s) => ({ opts: { ...DEFAULT_OPTS, mode: s.opts.mode } })),
      resetOutDir: () => {
        void getDefaultVideoDir()
          .then((dir) => {
            if (dir) set({ outDir: dir });
          })
          .catch(() => {});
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
      setLastNotifiedVersion: (version) => set({ lastNotifiedVersion: version }),

      checkForUpdates: () => {
        checking ??= (async () => {
          if (!isTauri() || (!import.meta.env.DEV && !(await supportsInAppUpdates()))) {
            set({ updateUnsupported: true, updateError: null });
            return false;
          }
          // Already resolved this launch: skip the duplicate network check.
          if (stagedUpdate && get().updateAvailable) return true;
          const update = await check({ timeout: UPDATE_CHECK_TIMEOUT_MS });
          if (!update?.available) {
            setStagedUpdate(null, false);
            set({ updateAvailable: null, updatePendingRestart: false, updateUnsupported: false });
            return false;
          }
          if (import.meta.env.DEV) {
            // A dev build can inspect available releases without staging an installer.
            await update.close?.().catch(() => {});
          } else {
            setStagedUpdate(update, false);
          }
          set({ updateAvailable: update.version, updateError: null, updateUnsupported: false });
          return true;
        })().finally(() => {
          checking = null;
        });
        return checking;
      },

      downloadUpdate: async () => {
        if (!isTauri() || import.meta.env.DEV || updaterInFlight) return;
        updaterInFlight = true;
        try {
          if (!(await supportsInAppUpdates())) {
            set({ updateUnsupported: true, updateError: null });
            return;
          }
          set({ updateError: null, updateUnsupported: false });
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
        if (!isTauri() || import.meta.env.DEV || updaterInFlight || get().queue) return;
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
        lastNotifiedVersion: s.lastNotifiedVersion,
        opts: s.opts,
        outDir: s.outDir,
      }),
      merge: hydrate,
    },
  ),
);
