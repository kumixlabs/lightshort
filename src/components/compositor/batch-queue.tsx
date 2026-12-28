import { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, FolderOpen, Loader2, RotateCcw, X } from "lucide-react";
import { useTranslations } from "use-intl";

import { toastError, toastInfo } from "@kumix/ui/custom/toast";
import { Alert, AlertDescription, AlertTitle } from "@kumix/ui/reui/alert";
import { Button } from "@kumix/ui/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@kumix/ui/ui/dialog";
import { Progress } from "@kumix/ui/ui/progress";
import { cancelCompose, composeVideo, openFolder, pickOutputDirectory } from "@/lib/commands";
import { buildFfmpegArgs } from "@/lib/compositor";
import { type combinations, joinPath } from "@/lib/utils";
import { useStore } from "@/stores/app-store";

interface BatchQueueProps {
  combos: ReturnType<typeof combinations>;
}

export function BatchQueue({ combos }: BatchQueueProps) {
  const t = useTranslations("BatchQueue");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const cancelRequest = useRef<Promise<boolean> | null>(null);

  const outDir = useStore((s) => s.outDir);
  const setOutDir = useStore((s) => s.setOutDir);
  const resetOutDir = useStore((s) => s.resetOutDir);
  const queue = useStore((s) => s.queue);
  const setQueue = useStore((s) => s.setQueue);
  const failures = useStore((s) => s.failures);
  const setFailures = useStore((s) => s.setFailures);
  const doneMsg = useStore((s) => s.doneMsg);
  const setDoneMsg = useStore((s) => s.setDoneMsg);
  const error = useStore((s) => s.error);
  const setError = useStore((s) => s.setError);
  const opts = useStore((s) => s.opts);

  const ready = combos.length > 0 && !!outDir;
  const currentCombo = queue ? combos.at(queue.done) : null;
  const curDur = currentCombo ? currentCombo.m.info.dur + (currentCombo.c?.info.dur ?? 0) : 1;
  const currentProgress =
    curDur > 0 && queue ? Math.min(1, Math.max(0, queue.elapsed / curDur)) : 0;
  const overall = queue ? (queue.done + currentProgress) / queue.total : 0;
  const overallPct = Math.round(overall * 100);

  const handlePickFolder = async () => {
    try {
      const dir = await pickOutputDirectory();
      if (dir) setOutDir(dir);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleRenderAll = async () => {
    if (!ready || useStore.getState().queue) return;
    cancelRequest.current = null;
    setCancelling(false);
    setDialogOpen(true);
    setQueue({ done: 0, elapsed: 0, total: combos.length });
    setFailures([]);
    setDoneMsg("");
    setError("");

    const fails: string[] = [];
    let completed = 0;
    let wasCancelled = false;
    for (let i = 0; i < combos.length; i++) {
      const combo = combos.at(i);
      if (!combo) break;
      const { m, c, r, name } = combo;
      const safeName = name.length > 80 ? name.slice(0, 80) : name;
      const output = joinPath(outDir, `short-${String(i + 1).padStart(3, "0")}_${safeName}.mp4`);
      setQueue({ done: i, elapsed: 0, total: combos.length });

      try {
        const args = buildFfmpegArgs(
          { main: m.path, cta: c?.path, reaction: r?.path, output },
          m.info,
          opts,
          c?.info,
        );
        await composeVideo(args);
        completed++;
      } catch (e) {
        if (String(e) === "cancelled") {
          wasCancelled = true;
          break;
        }
        fails.push(name);
        console.error(name, e);
      }
      if (cancelRequest.current && (await cancelRequest.current)) {
        wasCancelled = i + 1 < combos.length;
        break;
      }
    }

    setQueue(null);
    setCancelling(false);

    if (wasCancelled) {
      setDialogOpen(false);
      toastInfo({ message: t("cancelled", { done: completed, total: combos.length }) });
      return;
    }

    if (fails.length > 0) {
      setFailures(fails);
    } else {
      setDoneMsg(t("successMessage", { count: combos.length, dir: outDir }));
    }
  };

  const handleCancel = () => {
    if (!queue || cancelRequest.current) return;
    setCancelling(true);
    cancelRequest.current = cancelCompose().then(
      () => true,
      (err) => {
        console.error(err);
        cancelRequest.current = null;
        setCancelling(false);
        toastError({ message: t("cancelFailed") });
        return false;
      },
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Output folder */}
      <div className="border-border bg-card flex items-center justify-between gap-2 rounded-lg border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 text-sm font-semibold">{t("output")}</span>
          <span className="text-muted-foreground truncate text-sm">
            {outDir || t("selectFolder")}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon-sm"
            title={t("resetFolder")}
            aria-label={t("resetFolder")}
            disabled={!!queue}
            onClick={resetOutDir}
          >
            <RotateCcw className="size-3.5" />
          </Button>
          <Button variant="outline" size="sm" disabled={!!queue} onClick={handlePickFolder}>
            <FolderOpen className="mr-1.5 size-3.5" />
            {t("folder")}
          </Button>
        </div>
      </div>

      {/* Errors & Alerts */}
      {error && (
        <Alert variant="destructive">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <AlertTitle>{t("error")}</AlertTitle>
              <AlertDescription className="max-h-40 overflow-auto whitespace-pre-wrap">
                {error}
              </AlertDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={t("close")}
              title={t("close")}
              onClick={() => setError("")}
            >
              <X className="size-3.5" />
            </Button>
          </div>
        </Alert>
      )}

      {/* Render button */}
      <Button size="lg" disabled={!ready || !!queue} onClick={handleRenderAll} className="w-full">
        {queue
          ? t("rendering", { done: queue.done + 1, total: queue.total })
          : t("renderAll", { count: combos.length })}
      </Button>

      {/* Render Progress & Success Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(next) => {
          if (!queue) {
            setDialogOpen(next);
            if (!next) {
              setDoneMsg("");
              setFailures([]);
            }
          }
        }}
      >
        <DialogContent
          showCloseButton={!queue}
          className="border-border w-full max-w-md gap-0 overflow-hidden rounded-xl p-0 sm:max-w-md"
        >
          {queue ? (
            /* RENDERING STATE */
            <>
              <DialogHeader className="border-border min-w-0 border-b px-5 py-4">
                <div className="flex items-center gap-2">
                  <Loader2 className="text-primary size-4 shrink-0 animate-spin" />
                  <DialogTitle className="text-base font-semibold">
                    {t("renderingTitle")}
                  </DialogTitle>
                </div>
                <DialogDescription
                  className="block w-full min-w-0 truncate text-xs"
                  title={currentCombo?.name}
                >
                  {currentCombo ? t("processing", { name: currentCombo.name }) : t("starting")}
                </DialogDescription>
              </DialogHeader>

              <div className="flex flex-col gap-2 px-5 py-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground font-medium">
                    {t("videoOf", { done: queue.done + 1, total: queue.total })}
                  </span>
                  <span className="text-foreground font-mono tabular-nums">{overallPct}%</span>
                </div>
                <Progress value={overallPct} />
              </div>

              <DialogFooter className="border-border bg-muted/20 m-0 flex items-center justify-end gap-2 rounded-none border-t px-5 py-3">
                <Button variant="outline" size="sm" disabled={cancelling} onClick={handleCancel}>
                  {cancelling ? (
                    <>
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                      {t("cancelling")}
                    </>
                  ) : (
                    t("cancel")
                  )}
                </Button>
              </DialogFooter>
            </>
          ) : failures.length > 0 ? (
            /* FAILURE STATE */
            <>
              <DialogHeader className="border-border min-w-0 border-b px-5 py-4 pr-12">
                <div className="text-destructive flex items-center gap-2">
                  <AlertCircle className="size-5 shrink-0" />
                  <DialogTitle className="text-base font-semibold">{t("failedTitle")}</DialogTitle>
                </div>
                <DialogDescription className="min-w-0 text-xs">
                  {t("failedDescription", {
                    failed: failures.length,
                    done: combos.length - failures.length,
                  })}
                </DialogDescription>
              </DialogHeader>

              <div className="px-5 py-4">
                <div className="border-border bg-muted/30 max-h-40 overflow-y-auto overscroll-none rounded-md border p-2">
                  <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-xs">
                    {failures.map((f, idx) => (
                      <li key={`${f}-${idx}`} className="truncate" title={f}>
                        {f}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <DialogFooter className="border-border bg-muted/20 m-0 flex items-center justify-end gap-2 rounded-none border-t px-5 py-3">
                {outDir && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void openFolder(outDir).catch((err) => toastError({ message: String(err) }))
                    }
                  >
                    <FolderOpen className="mr-1.5 size-3.5" />
                    {t("openFolder")}
                  </Button>
                )}
                <Button size="sm" onClick={() => setDialogOpen(false)}>
                  {t("close")}
                </Button>
              </DialogFooter>
            </>
          ) : (
            /* SUCCESS STATE */
            <>
              <DialogHeader className="border-border min-w-0 border-b px-5 py-4 pr-12">
                <div className="flex items-center gap-2 text-emerald-500">
                  <CheckCircle2 className="size-5 shrink-0" />
                  <DialogTitle className="text-base font-semibold">{t("successTitle")}</DialogTitle>
                </div>
              </DialogHeader>

              <div className="px-5 py-4">
                <DialogDescription
                  className="text-muted-foreground min-w-0 text-xs wrap-break-word"
                  title={doneMsg}
                >
                  {doneMsg || t("successDefault", { count: combos.length })}
                </DialogDescription>
              </div>

              <DialogFooter className="border-border bg-muted/20 m-0 flex items-center justify-end gap-2 rounded-none border-t px-5 py-3">
                {outDir && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void openFolder(outDir).catch((err) => toastError({ message: String(err) }))
                    }
                  >
                    <FolderOpen className="mr-1.5 size-3.5" />
                    {t("openFolder")}
                  </Button>
                )}
                <Button size="sm" onClick={() => setDialogOpen(false)}>
                  {t("done")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
