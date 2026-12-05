import { Sparkles, Video } from "lucide-react";
import { useTranslations } from "use-intl";

import { useStore } from "@/stores/app-store";

export function ModeSelector() {
  const t = useTranslations("ModeSelector");
  const mode = useStore((s) => s.opts.mode);
  const updateOpts = useStore((s) => s.updateOpts);

  return (
    <div className="border-border bg-muted/40 grid grid-cols-2 gap-1 rounded-lg border p-1">
      <button
        type="button"
        aria-pressed={mode === "reaction"}
        onClick={() => updateOpts({ mode: "reaction" })}
        className={`focus-visible:ring-ring flex cursor-pointer items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-all outline-none focus-visible:ring-2 ${
          mode === "reaction"
            ? "bg-card text-foreground shadow-sm"
            : "text-muted-foreground hover:text-foreground"
        }`}
      >
        <Video className="size-3.5" />
        {t("reaction")}
      </button>
      <button
        type="button"
        aria-pressed={mode === "satisfying"}
        onClick={() => updateOpts({ mode: "satisfying" })}
        className={`focus-visible:ring-ring flex cursor-pointer items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-all outline-none focus-visible:ring-2 ${
          mode === "satisfying"
            ? "bg-card text-foreground shadow-sm"
            : "text-muted-foreground hover:text-foreground"
        }`}
      >
        <Sparkles className="size-3.5" />
        {t("satisfying")}
      </button>
    </div>
  );
}
