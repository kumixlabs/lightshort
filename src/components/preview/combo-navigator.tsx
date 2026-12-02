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

  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={t("previous")}
          disabled={comboIdx <= 0}
          onClick={() => setComboIdx((i) => i - 1)}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <span className="text-muted-foreground truncate text-xs">
          {comboIdx + 1}/{combos.length}: {currentCombo.name}
        </span>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={t("next")}
          disabled={comboIdx >= combos.length - 1}
          onClick={() => setComboIdx((i) => i + 1)}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
