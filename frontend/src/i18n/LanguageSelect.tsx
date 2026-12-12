import { LOCALE_NAMES, LOCALES, isLocale } from "./translate";
import { useLocale, useT } from "./I18nProvider";

/** A dropdown to choose the language of the interface. Each language is named in itself. */
export function LanguageSelect({ className = "" }: { className?: string }) {
  const t = useT();
  const { locale, setLocale } = useLocale();
  return (
    <label className={`flex items-center gap-2 text-sm text-zinc-400 ${className}`}>
      {t("language.label")}
      <select
        value={locale}
        onChange={(e) => isLocale(e.target.value) && setLocale(e.target.value)}
        className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100"
      >
        {LOCALES.map((l) => (
          <option key={l} value={l} lang={l}>
            {LOCALE_NAMES[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
