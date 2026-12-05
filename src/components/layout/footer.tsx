import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useTranslations } from "use-intl";

import { Badge } from "@kumix/ui/reui/badge";
import { checkFfmpeg } from "@/lib/commands";

export function Footer() {
  const t = useTranslations("Footer");
  const [ffmpegPath, setFfmpegPath] = useState<string | null>(null);
  const [ffmpegStatus, setFfmpegStatus] = useState<"loading" | "active" | "missing">("loading");

  useEffect(() => {
    let cancelled = false;

    checkFfmpeg()
      .then((path) => {
        if (!cancelled) {
          setFfmpegPath(path);
          setFfmpegStatus("active");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFfmpegStatus("missing");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <footer className="border-border bg-card/60 text-muted-foreground border-t px-6 py-2 text-xs backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
        {/* Left: FFmpeg Status */}
        <div className="flex min-w-0 items-center gap-2">
          {ffmpegStatus === "loading" && (
            <div className="flex items-center gap-1.5">
              <span className="bg-muted-foreground/40 size-2 animate-pulse rounded-full" />
              <span>{t("checking")}</span>
            </div>
          )}

          {ffmpegStatus === "active" && ffmpegPath && (
            <div className="flex min-w-0 items-center gap-1.5" title={ffmpegPath}>
              <span className="size-2 shrink-0 rounded-full bg-emerald-500" />
              <span className="text-foreground shrink-0 font-medium">FFmpeg:</span>
              <span className="text-muted-foreground truncate font-mono text-[11px]">
                {ffmpegPath}
              </span>
            </div>
          )}

          {ffmpegStatus === "missing" && (
            <div className="text-destructive flex min-w-0 flex-wrap items-center gap-2">
              <span className="bg-destructive size-2 shrink-0 rounded-full" />
              <span className="font-medium">{t("missing")}</span>
              <span className="text-muted-foreground hidden sm:inline">{t("missingHint")}</span>
              <button
                type="button"
                onClick={() => void openUrl("https://ffmpeg.org/download.html").catch(() => {})}
                className="text-primary cursor-pointer font-medium underline underline-offset-2 hover:opacity-80"
              >
                {t("installGuide")}
              </button>
            </div>
          )}
        </div>

        {/* Right: App Version */}
        <Badge variant="primary-light" size="xs" className="shrink-0 font-mono">
          v{__APP_VERSION__}
        </Badge>
      </div>
    </footer>
  );
}
