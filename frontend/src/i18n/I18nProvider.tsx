import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DEFAULT_LOCALE, isLocale, pickLocale, translator, type Locale, type Translate } from "./translate";

const STORAGE_KEY = "tonetool.language";

/** What the person chose before if the browser still has it, else what the browser prefers. */
function initialLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    // no storage (private window, blocked): fall through to the browser's preference
  }
  return pickLocale(typeof navigator === "undefined" ? [] : (navigator.languages?.length ? navigator.languages : [navigator.language]));
}

interface I18n {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
}

const I18nContext = createContext<I18n>({ locale: DEFAULT_LOCALE, setLocale: () => {}, t: translator(DEFAULT_LOCALE) });

/** Holds the language of the interface for the whole app, and keeps `<html lang>` in step with it. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState(initialLocale);
  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // not stored: the language still applies until the page is closed
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const value = useMemo(() => ({ locale, setLocale, t: translator(locale) }), [locale, setLocale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** The translator of the language in use: `const t = useT(); t("transport.play")`. */
export const useT = (): Translate => useContext(I18nContext).t;

/** The language in use and a way to change it. */
export function useLocale(): Pick<I18n, "locale" | "setLocale"> {
  const { locale, setLocale } = useContext(I18nContext);
  return { locale, setLocale };
}
