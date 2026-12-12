import { da } from "./da";
import { en, type Message, type MessageKey } from "./en";

export type { MessageKey } from "./en";

export const LOCALES = ["en", "da"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** What each language is called in itself, for the language picker. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", da: "Dansk" };

const CATALOGS: Record<Locale, Record<MessageKey, Message>> = { en, da };

export type Params = Readonly<Record<string, string | number>>;
/** Looks up a text and fills in its `{slots}`; see `en.ts`. */
export type Translate = (key: MessageKey, params?: Params) => string;

/** Whether `key` names a text (for keys built from data, such as an instrument's id, that may have no translation). */
export const hasMessage = (key: string): key is MessageKey => Object.hasOwn(en, key);

export const isLocale = (value: unknown): value is Locale => LOCALES.some((l) => l === value);

/**
 * The language to use given what the browser prefers (`navigator.languages`, most wanted first): the first
 * one that is supported, by its main part ("da-DK" is Danish), else English.
 */
export function pickLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const main = tag.toLowerCase().split("-")[0];
    const found = LOCALES.find((l) => l === main);
    if (found) return found;
  }
  return DEFAULT_LOCALE;
}

/** The slots of a text that is filled in as is: `{name}` becomes the parameter `name`; a slot with no parameter is left showing. */
const fill = (text: string, params: Params | undefined): string =>
  params ? text.replace(/\{(\w+)\}/g, (slot, name: string) => (name in params ? String(params[name]) : slot)) : text;

/** The translator for a language. Falls back to English for a text a catalog lacks (it should not, see `da.ts`). */
export function translator(locale: Locale): Translate {
  const plurals = new Intl.PluralRules(locale);
  return (key, params) => {
    const message = CATALOGS[locale][key] ?? en[key];
    if (typeof message === "string") return fill(message, params);
    const count = Number(params?.count ?? 0);
    return fill(message[plurals.select(count) === "one" ? "one" : "other"], params);
  };
}

/** English, for code that has no language handed to it (and for the tests). */
export const english: Translate = translator("en");
