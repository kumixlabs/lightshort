import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Globe,
  HardDrive,
  Loader2,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  SunMoon,
  Trash2,
} from "lucide-react";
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
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@kumix/ui/ui/dialog";
import { clearCache, getCacheSize, resetWindowState } from "@/lib/tauri";
import { formatBytes } from "@/lib/utils";
import { DEFAULT_SETTINGS, useStore } from "@/stores/app-store";
import type { Locale, Theme } from "@/types";

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-muted-foreground pt-4 pb-1 text-xs font-medium tracking-wide uppercase">
      {children}
    </p>
  );
}

function SettingRow({
  icon: Icon,
  label,
  hint,
  children,
}: {
  icon: typeof Globe;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <div className="bg-muted/60 flex size-8 shrink-0 items-center justify-center rounded-lg">
          <Icon className="text-muted-foreground size-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium">{label}</p>
          {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsDialog() {
  const t = useTranslations("Settings");
  const appT = useTranslations("App");
  const open = useStore((s) => s.settingsOpen);
  const setOpen = useStore((s) => s.setSettingsOpen);
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const [confirmReset, setConfirmReset] = useState(false);
  const [cacheBytes, setCacheBytes] = useState<number | null>(null);
  const [confirmCache, setConfirmCache] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (!open || clearing) return;
    let active = true;
    void getCacheSize()
      .catch(() => null)
      .then((size) => {
        if (active) setCacheBytes(size);
      });
    return () => {
      active = false;
    };
  }, [open, clearing]);

  const handleClearCache = async () => {
    setConfirmCache(false);
    setClearing(true);
    try {
      await clearCache();
      toastSuccess({ message: t("cacheCleared") });
    } catch {
      toastError({ message: t("cacheFailed") });
    } finally {
      setClearing(false);
    }
  };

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
        <DialogContent
          showCloseButton
          className="border-border w-140 max-w-[92vw] gap-0 overflow-hidden rounded-xl p-0 sm:max-w-[92vw]"
        >
          <DialogTitle className="sr-only">{t("title")}</DialogTitle>
          <DialogDescription className="sr-only">{t("description")}</DialogDescription>
          <div className="border-border flex min-w-0 items-center gap-2 border-b px-5 py-4 pr-12">
            <Settings className="text-muted-foreground size-5 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold">{t("title")}</h2>
              <p className="text-muted-foreground truncate text-xs">{t("description")}</p>
            </div>
          </div>

          <div className="max-h-[70vh] min-w-0 overflow-y-auto overscroll-none px-5 pb-4">
            <SectionTitle>{t("general")}</SectionTitle>
            <SettingRow icon={Globe} label={t("language")} hint={t("languageHint")}>
              <div className="w-52">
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
            </SettingRow>
            <div className="border-border border-t" />
            <SettingRow icon={SunMoon} label={t("appearance")} hint={t("appearanceHint")}>
              <div className="w-52">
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
            </SettingRow>

            <SectionTitle>{t("updates")}</SectionTitle>
            <UpdateCheckerRow />
            {cacheBytes !== null && (
              <>
                <div className="border-border border-t" />
                <SettingRow
                  icon={HardDrive}
                  label={t("cache")}
                  hint={t("cacheSize", { size: formatBytes(cacheBytes) })}
                >
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={clearing || cacheBytes === 0}
                    onClick={() => setConfirmCache(true)}
                  >
                    {clearing ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    )}
                    {clearing ? t("clearingCache") : t("clearCache")}
                  </Button>
                </SettingRow>
              </>
            )}
          </div>

          <div className="border-border bg-muted/20 flex items-center justify-between border-t px-5 py-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmReset(true)}
              className="text-muted-foreground hover:text-foreground text-xs"
            >
              <RotateCcw className="mr-1.5 size-3.5" />
              {t("reset")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              {t("close")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmCache}
        onOpenChange={setConfirmCache}
        title={t("cacheTitle")}
        description={t("cacheDescription")}
        confirmText={t("clearCache")}
        cancelText={t("resetDialogCancel")}
        onConfirm={() => void handleClearCache()}
      />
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
    <div className="flex flex-col gap-2 py-3">
      <div className="flex min-w-0 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="bg-muted/60 flex size-8 shrink-0 items-center justify-center rounded-lg">
            <Sparkles className="text-muted-foreground size-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium">{t("appVersion", { version: __APP_VERSION__ })}</p>
            <p
              className={`truncate text-xs ${
                checkError || updateError ? "text-destructive" : "text-muted-foreground"
              }`}
            >
              {statusText}
            </p>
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
    </div>
  );
}
