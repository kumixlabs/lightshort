import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "use-intl";

import { Button } from "@kumix/ui/ui/button";
import { useStore } from "@/stores/app-store";
import type { Combo } from "@/types";

interface ComboNavigatorProps {
  combos: Combo[];
  currentCombo?: Combo;
}

export function ComboNavigator({ combos, currentCombo }: ComboNavigatorProps) {
  const t = useTranslations("Preview");
  const comboIdx = useStore((s) => s.comboIdx);
  const setComboIdx = useStore((s) => s.setComboIdx);

  if (!currentCombo) return null;
  const safeIdx = Math.min(comboIdx, Math.max(combos.length - 1, 0));

  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          variant="outline"
          size="icon-sm"
          title={t("previous")}
          aria-label={t("previous")}
          disabled={safeIdx <= 0}
          onClick={() => setComboIdx((i) => Math.max(0, i - 1))}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <span className="text-muted-foreground truncate text-xs" title={currentCombo.name}>
          {safeIdx + 1}/{combos.length}: {currentCombo.name}
        </span>
        <Button
          variant="outline"
          size="icon-sm"
          title={t("next")}
          aria-label={t("next")}
          disabled={safeIdx >= combos.length - 1}
          onClick={() => setComboIdx((i) => Math.min(combos.length - 1, i + 1))}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
