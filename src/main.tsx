import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "@/App";
import { ErrorBoundary } from "@/components/providers/error-boundary";
import { I18nProvider } from "@/components/providers/i18n";
import { applyInitialTheme } from "@/hooks/use-theme";
import { STORAGE_KEY } from "@/stores/app-store";

import "@/styles/globals.css";

applyInitialTheme(STORAGE_KEY);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </I18nProvider>
  </StrictMode>,
);
