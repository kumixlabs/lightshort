import { useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { useTranslations } from "use-intl";

import { ToastContainer, toastSuccess } from "@kumix/ui/custom/toast";
import { SoundProvider } from "@kumix/ui/lib/sound";
import { TooltipProvider } from "@kumix/ui/motion/tooltip";
import { AdvancedOptions } from "@/components/compositor/advanced-options";
import { BatchQueue } from "@/components/compositor/batch-queue";
import { ModeSelector } from "@/components/compositor/mode-selector";
import { VideoPanels } from "@/components/compositor/video-panel";
import { Footer } from "@/components/layout/footer";
import { TitleBar } from "@/components/layout/title-bar";
import { ComboNavigator } from "@/components/preview/combo-navigator";
import { RealtimePreview } from "@/components/preview/realtime-preview";
import { SettingsDialog } from "@/components/settings/settings-dialog";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useTheme } from "@/hooks/use-theme";
import { getDefaultVideoDir, readAppConfig } from "@/lib/commands";
import { isTauri, supportsInAppUpdates } from "@/lib/tauri";
import { stem } from "@/lib/utils";
import { hydrate, useStore } from "@/stores/app-store";
import type { Combo } from "@/types";

export default function App() {
  useTheme();
  useKeyboardShortcuts();
  const t = useTranslations("App");
  const updaterT = useTranslations("Updater");

  const lists = useStore((s) => s.lists);
  const comboIdx = useStore((s) => s.comboIdx);
  const opts = useStore((s) => s.opts);
  const setQueue = useStore((s) => s.setQueue);
  const [configHydrated, setConfigHydrated] = useState(!isTauri());

  // Compute all combinations (Cartesian product with optional CTA / Reaction)
  const combos: Combo[] = useMemo(() => {
    const out: Combo[] = [];
    if (lists.main.length === 0) return out;

    const ctaItems: ((typeof lists.cta)[number] | undefined)[] =
      lists.cta.length > 0 ? lists.cta : [undefined];
    const reactionItems: ((typeof lists.reaction)[number] | undefined)[] =
      lists.reaction.length > 0 ? lists.reaction : [undefined];

    for (const m of lists.main) {
      for (const c of ctaItems) {
        for (const r of reactionItems) {
          const parts = [stem(m.path)];
          if (c) parts.push(stem(c.path));
          if (r) parts.push(stem(r.path));
          out.push({
            m,
            c,
            r,
            name: parts.join("__"),
          });
        }
      }
    }
    return out;
  }, [lists]);

  const combo = combos[Math.min(comboIdx, Math.max(combos.length - 1, 0))];

  // Listen to Tauri compose progress
  useEffect(() => {
    if (!isTauri()) return;
    const unlisten = listen<number>("compose-progress", (e) => {
      setQueue((q) => (q ? { ...q, elapsed: e.payload } : q));
    });
    return () => {
      void unlisten.then((f) => f()).catch(() => {});
    };
  }, [setQueue]);

  // Synchronize store from OS config file and set default Videos directory
  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    (async () => {
      try {
        const disk = await readAppConfig();
        if (disk && !cancelled) {
          const parsed = JSON.parse(disk);
          const state = parsed?.state;
          if (state && typeof state === "object") {
            const { opts, outDir, settings, lastNotifiedVersion } = state;
            useStore.setState((current) =>
              hydrate(
                {
                  opts,
                  ...(outDir ? { outDir } : {}),
                  settings,
                  ...(lastNotifiedVersion !== undefined ? { lastNotifiedVersion } : {}),
                },
                current,
              ),
            );
          }
        }
      } catch (err) {
        console.warn("[lightshort] failed to sync disk config on startup:", err);
      } finally {
        if (!cancelled) setConfigHydrated(true);
      }

      try {
        const vDir = await getDefaultVideoDir();
        if (vDir && !cancelled) {
          useStore.setState((current) => {
            if (!current.outDir) {
              return { outDir: vDir };
            }
            return {};
          });
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Silent update check once per launch on supported packaged builds;
  // auto-downloads in background, waits for manual click on "Restart to update"
  // in the title bar before installing.
  useEffect(() => {
    if (import.meta.env.DEV || !isTauri()) return;
    let active = true;
    void supportsInAppUpdates()
      .then((supported) => (supported && active ? useStore.getState().checkForUpdates() : false))
      .then((available) => (available && active ? useStore.getState().downloadUpdate() : undefined))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Show a one-time confirmation toast after restarting into a newly installed version,
  // waiting until disk config hydration finishes so `lastNotifiedVersion` isn't raced.
  useEffect(() => {
    if (!isTauri() || !configHydrated) return;
    let active = true;
    const frame = requestAnimationFrame(() => {
      if (!active) return;
      const state = useStore.getState();
      const previous = state.lastNotifiedVersion;
      if (previous === __APP_VERSION__) return;
      if (previous === null) {
        state.setLastNotifiedVersion(__APP_VERSION__);
        return;
      }
      const shown = toastSuccess({
        id: "updater-updated",
        message: updaterT("updated", { version: __APP_VERSION__ }),
        duration: 6000,
      });
      if (shown) state.setLastNotifiedVersion(__APP_VERSION__);
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [configHydrated, updaterT]);

  // Suppress WebView's browser context menu (Reload/Save As/Inspect) in packaged
  // production builds while keeping dev tools available and native Copy/Paste
  // working inside editable fields or selected text.
  useEffect(() => {
    if (import.meta.env.DEV || !isTauri()) return;
    const onContextMenu = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const target =
        event.target instanceof HTMLElement
          ? event.target
          : event.target instanceof Node
            ? event.target.parentElement
            : null;
      if (
        target?.isContentEditable ||
        target?.closest(
          'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="reset"]), textarea',
        ) ||
        window.getSelection()?.toString().trim()
      ) {
        return;
      }
      event.preventDefault();
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  return (
    <SoundProvider>
      <TooltipProvider delay={300}>
        <div className="bg-background text-foreground flex h-full w-full flex-col overflow-hidden">
          <TitleBar />

          <main className="flex-1 overflow-y-auto overscroll-none">
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-6">
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[7fr_3fr]">
                {/* ===== LEFT: EDITOR ===== */}
                <section className="flex min-w-0 flex-col gap-3">
                  <ModeSelector />
                  <VideoPanels />
                  <AdvancedOptions />
                  <BatchQueue combos={combos} />
                </section>

                {/* ===== RIGHT: PREVIEW ===== */}
                <section className="mx-auto flex w-full max-w-sm min-w-0 flex-col gap-3 lg:sticky lg:top-4 lg:max-w-none">
                  <ComboNavigator combos={combos} currentCombo={combo} />

                  {combo ? (
                    <RealtimePreview
                      paths={{
                        main: combo.m.path,
                        cta: combo.c?.path,
                        reaction: combo.r?.path,
                      }}
                      info={{
                        main: combo.m.info,
                        cta: combo.c?.info,
                        reaction: combo.r?.info,
                      }}
                      opts={opts}
                    />
                  ) : (
                    <div className="border-border text-muted-foreground flex aspect-9/16 items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm">
                      {t("emptyPreview")}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </main>

          <Footer />
        </div>
        <SettingsDialog />
        <ToastContainer position="bottom-right" />
      </TooltipProvider>
    </SoundProvider>
  );
}
