import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { useTranslations } from "use-intl";

import { Button } from "@kumix/ui/ui/button";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

function ErrorFallback({ error }: { error: Error }) {
  const t = useTranslations("ErrorBoundary");

  return (
    <div className="bg-background text-foreground flex h-full w-full flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="bg-destructive/10 text-destructive flex size-12 items-center justify-center rounded-full">
        <AlertTriangle className="size-6" />
      </div>
      <div className="max-w-md space-y-1.5">
        <h2 className="text-base font-semibold">{t("title")}</h2>
        <p className="text-muted-foreground text-xs">{t("description")}</p>
        <p className="bg-muted text-muted-foreground mt-2 rounded-md px-3 py-2 font-mono text-xs wrap-break-word">
          {error.message}
        </p>
      </div>
      <Button size="sm" onClick={() => window.location.reload()} className="gap-1.5">
        <RotateCcw className="size-3.5" />
        {t("reload")}
      </Button>
    </div>
  );
}

/** Catches uncaught render errors so the desktop webview shows a recovery screen instead of a blank window. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Uncaught UI error:", error, info);
  }

  render() {
    if (this.state.error) {
      return <ErrorFallback error={this.state.error} />;
    }
    return this.props.children;
  }
}
