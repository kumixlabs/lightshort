import type { RefObject } from "react";
import { useFormatter, useTranslations } from "use-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@kumix/ui/ui/dialog";

export function AboutDialog({
  open,
  onOpenChange,
  returnFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: RefObject<HTMLButtonElement | null>;
}) {
  const t = useTranslations("About");
  const appT = useTranslations("App");
  const format = useFormatter();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="border-border max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-sm"
        finalFocus={returnFocus}
      >
        <DialogHeader className="items-center pt-4 text-center">
          <img src="/logo.png" alt="" className="mb-2 size-16 rounded-2xl" />
          <DialogTitle className="text-xl font-semibold">{appT("name")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
          <div className="text-muted-foreground text-xs">
            <p>{t("version", { version: __APP_VERSION__ })}</p>
            {__APP_VERSION_DATE__ && (
              <p>
                {t("versionDate", {
                  date: format.dateTime(new Date(__APP_VERSION_DATE__), {
                    dateStyle: "long",
                    timeZone: "UTC",
                  }),
                })}
              </p>
            )}
          </div>
        </DialogHeader>
        <p className="text-muted-foreground text-center text-xs">
          {t.rich("rights", {
            year: String(new Date().getFullYear()),
            author: "Kumix Labs",
            strong: (chunks) => <strong>{chunks}</strong>,
          })}
        </p>
      </DialogContent>
    </Dialog>
  );
}
