import { beforeEach, describe, expect, it, mock } from "bun:test";

import { DEFAULT_OPTS } from "@/lib/compositor";
import type { VideoItem } from "@/types";

// Mock localStorage before store import.
const storage: Record<string, string> = {};
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key: string) => storage[key] ?? null,
    setItem: (key: string, value: string) => {
      storage[key] = value;
    },
    removeItem: (key: string) => {
      delete storage[key];
    },
  },
  writable: true,
});
// The updater only runs inside the Tauri webview.
const mockWindow: Record<string, unknown> = { __TAURI_INTERNALS__: {} };
Object.defineProperty(globalThis, "window", {
  value: mockWindow,
  configurable: true,
  writable: true,
});

const relaunch = mock(async () => {});
const install = mock(async () => {});
const close = mock(async () => {});
let onDownload: (onEvent: (event: unknown) => void) => void | Promise<void> = () => {};
let checkError: Error | null = null;
const download = mock(async (onEvent: (event: unknown) => void) => onDownload(onEvent));
const check = mock(async () => {
  if (checkError) throw checkError;
  return {
    available: true,
    version: "9.9.9",
    download,
    install,
    close,
  };
});

let supportsInAppUpdatesVal = true;

mock.module("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string) =>
    cmd === "supports_in_app_updates" ? supportsInAppUpdatesVal : null,
  convertFileSrc: (p: string) => p,
}));
const tauri = await import("@/lib/tauri");
mock.module("@/lib/tauri", () => ({ ...tauri, isDevBuild: false }));
mock.module("@tauri-apps/plugin-process", () => ({
  relaunch,
  exit: async () => {},
  restart: relaunch,
}));
mock.module("@tauri-apps/plugin-updater", () => ({ check }));

const { DEFAULT_SETTINGS, hydrate, useStore } = await import("./app-store");

const clip: VideoItem = {
  path: "a.mp4",
  info: { w: 1, h: 1, fps: 30, dur: 1, audio: true },
};
const render = { done: 0, elapsed: 0, total: 1 };
const persisted = (state: object) => {
  storage["lightshort-settings"] = JSON.stringify({ state, version: 0 });
};

describe("app-store", () => {
  beforeEach(async () => {
    mockWindow.__TAURI_INTERNALS__ = {};
    supportsInAppUpdatesVal = true;
    checkError = null;
    install.mockImplementation(async () => {});
    // Fresh undownloaded release for every test: the staged handle lives for the whole launch.
    useStore.setState({ updateAvailable: null, updateUnsupported: false, queue: null });
    await useStore.getState().checkForUpdates();
    relaunch.mockClear();
    download.mockClear();
    install.mockClear();
    check.mockClear();
    onDownload = () => {};
    useStore.setState({
      lists: { main: [], cta: [], reaction: [] },
      settings: { ...DEFAULT_SETTINGS },
      updateProgress: null,
      updatePendingRestart: false,
      updateError: null,
    });
  });

  it("shares concurrent update checks", async () => {
    useStore.setState({ updateAvailable: null });
    const { checkForUpdates } = useStore.getState();
    const first = checkForUpdates();
    expect(checkForUpdates()).toBe(first);
    await first;
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("resolves the release once per launch", async () => {
    useStore.setState({ updateAvailable: null });
    expect(await useStore.getState().checkForUpdates()).toBe(true);
    expect(await useStore.getState().checkForUpdates()).toBe(true);
    expect(check).toHaveBeenCalledTimes(1);
    expect(useStore.getState().updateAvailable).toBe("9.9.9");
  });

  it("downloadUpdate reports progress, then waits for a manual restart", async () => {
    const seen: number[] = [];
    onDownload = (onEvent: (event: unknown) => void) => {
      onEvent({ event: "Started", data: { contentLength: 100 } });
      onEvent({ event: "Progress", data: { chunkLength: 40 } });
      seen.push(useStore.getState().updateProgress?.received ?? -1);
      onEvent({ event: "Progress", data: { chunkLength: 60 } });
    };
    await useStore.getState().downloadUpdate();
    expect(seen).toEqual([40]);
    expect(useStore.getState().updatePendingRestart).toBe(true);
    expect(useStore.getState().updateProgress).toBeNull();
    expect(install).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();
  });

  it("installUpdate installs the downloaded release and relaunches without downloading twice", async () => {
    await useStore.getState().downloadUpdate();
    await useStore.getState().installUpdate();
    expect(download).toHaveBeenCalledTimes(1);
    expect(install).toHaveBeenCalledTimes(1);
    expect(relaunch).toHaveBeenCalledTimes(1);
  });

  it("never interrupts a running render", async () => {
    useStore.setState({ queue: render });
    await useStore.getState().installUpdate();
    expect(download).not.toHaveBeenCalled();
    expect(install).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();
  });

  it("does nothing outside Tauri", async () => {
    delete mockWindow.__TAURI_INTERNALS__;
    useStore.setState({ updateAvailable: null, updatePendingRestart: false });
    expect(await useStore.getState().checkForUpdates()).toBe(false);
    await useStore.getState().downloadUpdate();
    await useStore.getState().installUpdate();
    expect(useStore.getState().updateAvailable).toBeNull();
    expect(useStore.getState().updatePendingRestart).toBe(false);
  });

  it("keeps the staged download when install fails, so a retry does not re-download", async () => {
    let fail = true;
    install.mockImplementation(async () => {
      if (fail) throw new Error("NSIS failed");
    });

    await useStore.getState().downloadUpdate();
    await useStore.getState().installUpdate();
    expect(download).toHaveBeenCalledTimes(1);
    expect(useStore.getState().updateError).toContain("NSIS failed");
    expect(useStore.getState().updateProgress).toBeNull();
    expect(useStore.getState().updatePendingRestart).toBe(true);

    fail = false;
    await useStore.getState().installUpdate();
    expect(download).toHaveBeenCalledTimes(1);
    expect(useStore.getState().updateError).toBeNull();
    expect(relaunch).toHaveBeenCalledTimes(1);
  });

  it("deduplicates concurrent downloads and installs", async () => {
    let release!: () => void;
    const downloadOnce = mock(
      async () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    download.mockImplementationOnce(downloadOnce);

    const first = useStore.getState().downloadUpdate();
    const second = useStore.getState().installUpdate();
    await new Promise((r) => setTimeout(r, 10));
    release();
    await Promise.all([first, second]);

    expect(downloadOnce).toHaveBeenCalledTimes(1);
    expect(install).not.toHaveBeenCalled();
    expect(useStore.getState().updatePendingRestart).toBe(true);
  });

  it("hydrate drops unknown settings and keeps defaults for missing options", () => {
    persisted({ settings: { theme: "neon", locale: "xx", autoUpdate: false }, opts: { blur: 12 } });
    const hydrated = hydrate(JSON.parse(storage["lightshort-settings"]).state, useStore.getState());
    expect(hydrated.settings).toEqual(DEFAULT_SETTINGS);
    expect(hydrated.opts).toEqual({ ...DEFAULT_OPTS, blur: 12 });
    expect(hydrated.lists.main).toEqual([]);
    persisted({ settings: { theme: "dark", locale: "id" } });
    const valid = hydrate(JSON.parse(storage["lightshort-settings"]).state, useStore.getState());
    expect(valid.settings).toEqual({ theme: "dark", locale: "id" });

    const corrupt = hydrate("not-an-object", useStore.getState());
    expect(corrupt.settings).toEqual(DEFAULT_SETTINGS);

    const corruptOpts = hydrate(
      { opts: { mode: "bad", pipScale: -5, blur: "fast", color: "red" } },
      useStore.getState(),
    );
    expect(corruptOpts.opts).toEqual(DEFAULT_OPTS);

    const staleEphemeral = hydrate(
      { settingsOpen: true, settings: { theme: "dark" } },
      useStore.getState(),
    );
    expect(staleEphemeral.settingsOpen).toBe(false);
    expect(staleEphemeral.settings.theme).toBe("dark");
  });

  it("marks updateUnsupported when in-app updates are unavailable", async () => {
    supportsInAppUpdatesVal = false;
    useStore.setState({ updateAvailable: null, updateUnsupported: false });
    expect(await useStore.getState().checkForUpdates()).toBe(false);
    expect(useStore.getState().updateUnsupported).toBe(true);
    expect(check).not.toHaveBeenCalled();
  });

  it("never persists queue state", () => {
    useStore.setState({ lists: { ...useStore.getState().lists, main: [clip] }, queue: render });
    const { state } = JSON.parse(storage["lightshort-settings"]);
    expect(state.queue).toBeUndefined();
    expect(state.settings).toBeDefined();
    expect(state.opts).toBeDefined();
    expect(state.outDir).toBeDefined();
  });
});
