import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  LOCALE_STORAGE_KEY,
  LocaleCtx,
  readInitialLocale,
  useLocale,
  type Locale,
  type LocaleApi,
} from "@/hooks/useLocale";

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readInitialLocale);

  useEffect(() => {
    document.documentElement.lang = locale === "en" ? "en" : "zh-CN";
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    document.documentElement.lang = next === "en" ? "en" : "zh-CN";
    setLocaleState(next);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const next: Locale = prev === "en" ? "zh" : "en";
      document.documentElement.lang = next === "en" ? "en" : "zh-CN";
      try {
        localStorage.setItem(LOCALE_STORAGE_KEY, next);
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const api = useMemo<LocaleApi>(
    () => ({
      locale,
      isEn: locale === "en",
      setLocale,
      toggleLocale,
      t: (en, zh) => (locale === "en" ? en : zh),
    }),
    [locale, setLocale, toggleLocale],
  );

  return <LocaleCtx.Provider value={api}>{children}</LocaleCtx.Provider>;
}

export function LangToggle() {
  const { isEn, toggleLocale } = useLocale();
  return (
    <button
      type="button"
      className="nbtn"
      onClick={toggleLocale}
      title={isEn ? "切换中文" : "Switch to English"}
      style={{ borderRadius: 999, padding: "6px 11px", fontWeight: 600, fontSize: 12 }}
    >
      {isEn ? "中文" : "EN"}
    </button>
  );
}
