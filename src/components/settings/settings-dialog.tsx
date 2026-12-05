import { useState } from "react";
import { ArrowRight, CheckCircle2, Download, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { useTranslations } from "use-intl";

import { ConfirmDialog } from "@kumix/ui/custom/confirm-dialog";
import { toastError, toastSuccess } from "@kumix/ui/custom/toast";
import {
  MorphSelect,
  MorphSelectContent,
  MorphSelectItem,
  MorphSelectTrigger,
  MorphSelectValue,
} from "@kumix/ui/motion/select-morph";
import { Button } from "@kumix/ui/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@kumix/ui/ui/dialog";
import { Label } from "@kumix/ui/ui/label";
import { Separator } from "@kumix/ui/ui/separator";
import { resetWindowState } from "@/lib/tauri";
import { formatBytes } from "@/lib/utils";
import { DEFAULT_SETTINGS, useStore } from "@/stores/app-store";
import type { Locale, Theme } from "@/types";

export function SettingsDialog() {
  const t = useTranslations("Settings");
  const appT = useTranslations("App");
  const open = useStore((s) => s.settingsOpen);
  const setOpen = useStore((s) => s.setSettingsOpen);
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleReset = async () => {
    setConfirmReset(false);
    try {
      await resetWindowState();
      updateSettings(DEFAULT_SETTINGS);
      setOpen(false);
      toastSuccess({ message: t("resetSuccess") });
    } catch (err) {
      toastError({
        message: appT("commandFailed", { error: err instanceof Error ? err.message : String(err) }),
      });
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto overscroll-none sm:max-w-md">
          <DialogHeader className="min-w-0 pr-12">
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>

          <div className="min-w-0 space-y-5">
            <section className="space-y-3">
              <h3 className="text-sm font-semibold">{t("general")}</h3>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label>{t("language")}</Label>
                  <p className="text-muted-foreground text-xs">{t("languageHint")}</p>
                </div>
                <div className="w-32 shrink-0">
                  <MorphSelect
                    value={settings.locale}
                    onValueChange={(v) => v && updateSettings({ locale: v as Locale })}
                  >
                    <MorphSelectTrigger>
                      <MorphSelectValue />
                    </MorphSelectTrigger>
                    <MorphSelectContent>
                      <MorphSelectItem value="en">English</MorphSelectItem>
                      <MorphSelectItem value="id">Indonesia</MorphSelectItem>
                    </MorphSelectContent>
                  </MorphSelect>
                </div>
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label>{t("appearance")}</Label>
                  <p className="text-muted-foreground text-xs">{t("appearanceHint")}</p>
                </div>
                <div className="w-32 shrink-0">
                  <MorphSelect
                    value={settings.theme}
                    onValueChange={(v) => v && updateSettings({ theme: v as Theme })}
                  >
                    <MorphSelectTrigger>
                      <MorphSelectValue />
                    </MorphSelectTrigger>
                    <MorphSelectContent>
                      <MorphSelectItem value="system">{appT("mode.system")}</MorphSelectItem>
                      <MorphSelectItem value="light">{appT("mode.light")}</MorphSelectItem>
                      <MorphSelectItem value="dark">{appT("mode.dark")}</MorphSelectItem>
                    </MorphSelectContent>
                  </MorphSelect>
                </div>
              </div>
            </section>

            <Separator />

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">{t("updates")}</h3>
              <UpdateCheckerRow />
            </section>

            <Separator />

            <div className="flex items-center justify-between">
              <Button variant="outline" size="sm" onClick={() => setConfirmReset(true)}>
                {t("reset")}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
                {t("close")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title={t("resetDialogTitle")}
        description={t("resetDialogDescription")}
        confirmText={t("resetDialogConfirm")}
        cancelText={t("resetDialogCancel")}
        onConfirm={() => void handleReset()}
      />
    </>
  );
}

function UpdateCheckerRow() {
  const t = useTranslations("Settings");
  const updaterT = useTranslations("Updater");
  // Local state covers only the manual check and install trigger; download/install
  // go through the store so background download and this row share one guard.
  const [status, setStatus] = useState<"idle" | "checking" | "latest">("idle");
  const [installing, setInstalling] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const updateAvailable = useStore((s) => s.updateAvailable);
  const updateProgress = useStore((s) => s.updateProgress);
  const updatePendingRestart = useStore((s) => s.updatePendingRestart);
  const updateUnsupported = useStore((s) => s.updateUnsupported);
  const updateError = useStore((s) => s.updateError);
  const checkForUpdates = useStore((s) => s.checkForUpdates);
  const downloadUpdate = useStore((s) => s.downloadUpdate);
  const installUpdate = useStore((s) => s.installUpdate);
  const rendering = useStore((s) => !!s.queue);

  const handleInstallUpdate = async () => {
    if (installing || rendering) return;
    setInstalling(true);
    try {
      await installUpdate();
    } finally {
      setInstalling(false);
    }
  };

  const handleCheckUpdate = async () => {
    setStatus("checking");
    setCheckError(null);
    try {
      const available = await checkForUpdates();
      const unsupported = useStore.getState().updateUnsupported;
      setStatus(available || unsupported ? "idle" : "latest");
    } catch (err) {
      setStatus("idle");
      setCheckError(err instanceof Error ? err.message : t("checkUpdateFailed"));
    }
  };

  const downloading = !!updateProgress;
  const busy = installing || downloading;
  const statusText =
    status === "checking"
      ? t("checkingUpdates")
      : (checkError ??
        (updateError
          ? t("updateFailed", { error: updateError })
          : updateProgress
            ? updateProgress.total
              ? t("downloadingUpdateWithTotal", {
                  received: formatBytes(updateProgress.received),
                  total: formatBytes(updateProgress.total),
                })
              : t("downloadingUpdate", { received: formatBytes(updateProgress.received) })
            : updatePendingRestart && updateAvailable
              ? t("restartToInstall", { version: updateAvailable })
              : updateAvailable
                ? t("updateAvailable", { version: updateAvailable })
                : updateUnsupported
                  ? import.meta.env.DEV
                    ? updaterT("notInPackaged")
                    : updaterT("unsupported")
                  : status === "latest"
                    ? t("upToDateStatus")
                    : t("checkGitHubHint")));

  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="flex min-w-0 items-center gap-3">
        <div className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-lg">
          <Sparkles className="text-muted-foreground size-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium">{t("appVersion", { version: __APP_VERSION__ })}</p>
          <p className="text-muted-foreground truncate text-xs">{statusText}</p>
        </div>
      </div>
      <div className="shrink-0">
        {updateAvailable && !downloading && (!import.meta.env.DEV || updatePendingRestart) ? (
          updatePendingRestart ? (
            <Button
              size="sm"
              disabled={installing || rendering}
              onClick={() => void handleInstallUpdate()}
              className="gap-1.5"
            >
              {installing ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  {t("updating")}
                </>
              ) : (
                <>
                  {t("restartToUpdate")}
                  <ArrowRight className="size-3.5" />
                </>
              )}
            </Button>
          ) : (
            <Button size="sm" onClick={() => void downloadUpdate()} className="gap-1.5">
              <Download className="size-3.5" />
              {updateError ? t("tryAgain") : t("downloadTo", { version: updateAvailable })}
            </Button>
          )
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={status === "checking" || busy}
            onClick={handleCheckUpdate}
            className="gap-1.5"
          >
            {status === "checking" || busy ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : status === "latest" ? (
              <CheckCircle2 className="size-3.5 text-emerald-500" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            {status === "checking"
              ? t("checking")
              : busy
                ? t("updating")
                : status === "latest"
                  ? t("upToDate")
                  : t("checkUpdates")}
          </Button>
        )}
      </div>
    </div>
  );
}
