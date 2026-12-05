import { Plus, X } from "lucide-react";
import { useTranslations } from "use-intl";

import { Badge } from "@kumix/ui/reui/badge";
import { Button } from "@kumix/ui/ui/button";
import { pickVideos } from "@/lib/commands";
import { basename, formatDuration } from "@/lib/utils";
import { useStore } from "@/stores/app-store";
import type { PanelKey } from "@/types";

export function VideoPanels() {
  const t = useTranslations("VideoPanels");
  const lists = useStore((s) => s.lists);
  const queue = useStore((s) => s.queue);
  const opts = useStore((s) => s.opts);
  const addVideos = useStore((s) => s.addVideos);
  const removeVideo = useStore((s) => s.removeVideo);
  const setError = useStore((s) => s.setError);

  const satisfying = opts.mode === "satisfying";
  const panels: { key: PanelKey; label: string; hint: string; optional?: boolean }[] = [
    { key: "main", label: t("main"), hint: t("mainHint") },
    { key: "cta", label: t("cta"), hint: t("ctaHint"), optional: true },
    {
      key: "reaction",
      label: satisfying ? t("satisfying") : t("reaction"),
      hint: satisfying ? t("satisfyingHint") : t("reactionHint"),
      optional: true,
    },
  ];

  const handleAdd = async (key: PanelKey) => {
    try {
      const { items, failed } = await pickVideos();
      if (items.length > 0) {
        setError("");
        addVideos(key, items);
      }
      if (failed.length > 0) {
        setError(t("probeFailed", { files: failed.map(basename).join(", ") }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {panels.map(({ key, label, hint, optional }) => {
        const items = lists[key];
        return (
          <div key={key} className="border-border bg-card rounded-lg border">
            <div className="flex items-center justify-between gap-2 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">{label}</span>
                <Badge variant={items.length ? "secondary" : "outline"} size="sm">
                  {items.length}
                </Badge>
                {optional && (
                  <Badge variant="outline" size="xs" className="text-muted-foreground">
                    {t("optional")}
                  </Badge>
                )}
                <span className="text-muted-foreground/70 text-xs">{hint}</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                disabled={!!queue}
                onClick={() => void handleAdd(key)}
              >
                <Plus className="mr-1.5 size-3.5" />
                {t("add")}
              </Button>
            </div>

            {items.length > 0 && (
              <div className="border-border flex max-h-44 flex-col gap-1 overflow-y-auto border-t px-2 py-2">
                {items.map((it, i) => (
                  <div
                    key={`${it.path}-${i}`}
                    className="group hover:bg-accent flex items-center gap-2 rounded px-2 py-1"
                  >
                    <span className="min-w-0 truncate text-sm" title={it.path}>
                      {basename(it.path)}
                    </span>
                    <Badge variant="secondary" size="sm" className="ml-auto shrink-0">
                      {it.info.w}×{it.info.h} · {formatDuration(it.info.dur)}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="shrink-0"
                      disabled={!!queue}
                      aria-label={`${t("remove")} ${basename(it.path)}`}
                      onClick={() => removeVideo(key, i)}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
