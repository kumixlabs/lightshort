import { useEffect, useMemo } from "react";
import { listen } from "@tauri-apps/api/event";
import { useTranslations } from "use-intl";

import { ToastContainer } from "@kumix/ui/custom/toast";
import { SoundProvider } from "@kumix/ui/lib/sound";
import { TooltipProvider } from "@kumix/ui/motion/tooltip";
import { AdvancedOptions } from "@/components/compositor/advanced-options";
import { BatchQueue } from "@/components/compositor/batch-queue";
import { ModeSelector } from "@/components/compositor/mode-selector";
import { VideoPanels } from "@/components/compositor/video-panel";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { ComboNavigator } from "@/components/preview/combo-navigator";
import { RealtimePreview } from "@/components/preview/realtime-preview";
import { SettingsDialog } from "@/components/settings/settings-dialog";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useTheme } from "@/hooks/use-theme";
import { getDefaultVideoDir, readAppConfig } from "@/lib/commands";
import { isTauri } from "@/lib/tauri";
import { stem } from "@/lib/utils";
import { hydrate, useStore } from "@/stores/app-store";
import type { Combo } from "@/types";

export default function App() {
  useTheme();
  useKeyboardShortcuts();
  const t = useTranslations("App");

  const lists = useStore((s) => s.lists);
  const comboIdx = useStore((s) => s.comboIdx);
  const opts = useStore((s) => s.opts);
  const setQueue = useStore((s) => s.setQueue);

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
      setQueue((q) => (q ? { ...q, pct: e.payload } : q));
    });
    return () => {
      unlisten.then((f) => f());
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
            const { opts, outDir, settings } = state;
            useStore.setState((current) =>
              hydrate({ opts, ...(outDir ? { outDir } : {}), settings }, current),
            );
          }
        }
      } catch {}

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

  // Silent update check once per launch; auto-downloads in background, waits
  // for manual click on "Restart to update" in header before installing.
  useEffect(() => {
    void useStore
      .getState()
      .checkForUpdates()
      .then((available) => (available ? useStore.getState().downloadUpdate() : undefined))
      .catch(() => {});
  }, []);

  return (
    <SoundProvider>
      <TooltipProvider delay={300}>
        <div className="bg-background text-foreground flex h-full w-full flex-col">
          <Header />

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
                <section className="sticky top-4 flex min-w-0 flex-col gap-3">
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
