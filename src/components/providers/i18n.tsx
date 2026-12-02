import { type ReactNode, useEffect } from "react";
import { IntlProvider } from "use-intl";

import { useStore } from "@/stores/app-store";
import en from "../../../messages/en.json";
import id from "../../../messages/id.json";

const MESSAGES = { en, id } as const;

/**
 * `use-intl` provider over the app's message catalogs. The active locale lives
 * in persisted Zustand settings and keeps `<html lang>` synchronized.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const locale = useStore((s) => s.settings.locale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <IntlProvider locale={locale} messages={MESSAGES[locale]} timeZone="UTC">
      {children}
    </IntlProvider>
  );
}
