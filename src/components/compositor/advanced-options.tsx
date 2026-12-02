import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { useTranslations } from "use-intl";

import { Button } from "@kumix/ui/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@kumix/ui/ui/collapsible";
import { Input } from "@kumix/ui/ui/input";
import { Slider } from "@kumix/ui/ui/slider";
import { useStore } from "@/stores/app-store";

const PRESET_COLORS = [
  { label: "presetDigital", hex: "#00FF00" },
  { label: "presetStudio", hex: "#00B140" },
  { label: "presetBlue", hex: "#0047AB" },
];

export function AdvancedOptions() {
  const t = useTranslations("AdvancedOptions");
  const opts = useStore((s) => s.opts);
  const updateOpts = useStore((s) => s.updateOpts);
  const resetOpts = useStore((s) => s.resetOpts);

  const hexColor = opts.color.startsWith("0x") ? `#${opts.color.slice(2)}` : opts.color;
  const [typedHex, setTypedHex] = useState(hexColor);

  useEffect(() => {
    setTypedHex(hexColor);
  }, [hexColor]);

  const num = (v: number | readonly number[] | null) => (Array.isArray(v) ? v[0] : (v ?? 0));

  const handleHexChange = (val: string) => {
    let clean = val.trim();
    if (!clean.startsWith("#")) {
      clean = `#${clean}`;
    }
    setTypedHex(clean);
    const hex = clean.slice(1);
    if (/^[0-9A-Fa-f]{6}$/.test(hex)) {
      updateOpts({ color: `0x${hex.toUpperCase()}` });
    }
  };

  return (
    <Collapsible defaultOpen={false} className="border-border bg-card rounded-lg border">
      <div className="flex items-center justify-between px-4 py-2.5">
        <CollapsibleTrigger className="text-muted-foreground hover:text-foreground flex flex-1 cursor-pointer items-center text-sm">
          {t("title")}
        </CollapsibleTrigger>
        <Button
          variant="ghost"
          size="icon-sm"
          title={t("reset")}
          aria-label={t("reset")}
          onClick={resetOpts}
        >
          <RotateCcw className="size-3.5" />
        </Button>
      </div>

      <CollapsibleContent className="border-border flex flex-col gap-4 border-t px-4 py-3">
        {/* Reaction Mode Options */}
        {opts.mode === "reaction" && (
          <>
            <label className="text-muted-foreground grid gap-2 text-sm">
              <span>{t("reactionSize", { percent: Math.round(opts.pipScale * 100) })}</span>
              <Slider
                min={10}
                max={50}
                value={[Math.round(opts.pipScale * 100)]}
                onValueChange={(v) => updateOpts({ pipScale: num(v) / 100 })}
              />
            </label>

            <label className="text-muted-foreground grid gap-2 text-sm">
              <span>{t("margin", { px: opts.margin })}</span>
              <Slider
                min={0}
                max={80}
                step={5}
                value={[opts.margin]}
                onValueChange={(v) => updateOpts({ margin: num(v) })}
              />
            </label>

            <div className="text-muted-foreground grid gap-2 text-sm">
              <span>{t("chromaKeyColor")}</span>
              <div className="flex flex-wrap items-center gap-2">
                <div className="border-border relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border">
                  <input
                    type="color"
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                    value={hexColor.toLowerCase()}
                    onChange={(e) =>
                      updateOpts({ color: `0x${e.currentTarget.value.slice(1).toUpperCase()}` })
                    }
                  />
                  <span className="size-full rounded" style={{ backgroundColor: hexColor }} />
                </div>

                <Input
                  type="text"
                  maxLength={7}
                  value={typedHex}
                  placeholder="#00FF00"
                  onChange={(e) => handleHexChange(e.currentTarget.value)}
                  onBlur={() => setTypedHex(hexColor)}
                  className="h-8 w-24 font-mono text-xs uppercase"
                />

                <div className="flex items-center gap-1">
                  {PRESET_COLORS.map((p) => (
                    <Button
                      key={p.hex}
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        setTypedHex(p.hex);
                        updateOpts({ color: `0x${p.hex.slice(1)}` });
                      }}
                    >
                      {t(p.label)}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {/* Satisfying Mode Options */}
        {opts.mode === "satisfying" && (
          <label className="text-muted-foreground grid gap-2 text-sm">
            <span>{t("backgroundBlur", { px: opts.blur })}</span>
            <Slider
              min={5}
              max={60}
              step={5}
              value={[opts.blur]}
              onValueChange={(v) => updateOpts({ blur: num(v) })}
            />
          </label>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
