import { ArrowRight, Settings } from "lucide-react";
import { useTranslations } from "use-intl";

import { Tooltip, TooltipContent, TooltipTrigger } from "@kumix/ui/motion/tooltip";
import { Button } from "@kumix/ui/ui/button";
import { useStore } from "@/stores/app-store";

export function Header() {
  const appT = useTranslations("App");
  const t = useTranslations("Header");
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const updateAvailable = useStore((s) => s.updateAvailable);
  const updatePendingRestart = useStore((s) => s.updatePendingRestart);
  const installUpdate = useStore((s) => s.installUpdate);
  const rendering = useStore((s) => !!s.queue);

  return (
    <header className="border-border bg-background/80 flex items-center justify-between border-b px-4 py-3 backdrop-blur-sm">
      <div className="flex min-w-0 items-center gap-2.5">
        <img src="/favicon.png" alt={appT("name")} className="size-6 shrink-0" />
        <div className="flex min-w-0 flex-col">
          <h1 className="text-sm leading-tight font-semibold">{appT("name")}</h1>
          <p className="text-muted-foreground hidden truncate text-[11px] sm:block">
            {appT("tagline")}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {updatePendingRestart && updateAvailable && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="default"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                disabled={rendering}
                onClick={() => void installUpdate()}
              >
                {t("restartToUpdate")}
                <ArrowRight className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {t("restartToUpdateTooltip", { version: updateAvailable })}
            </TooltipContent>
          </Tooltip>
        )}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="shrink-0"
              aria-label={t("settings")}
              onClick={() => setSettingsOpen(true)}
            >
              <Settings className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t("settingsTooltip")}</TooltipContent>
        </Tooltip>
      </div>
    </header>
  );
}
