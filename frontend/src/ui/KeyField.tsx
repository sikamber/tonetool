import type { Key, Mode } from "../api/types";
import { useT } from "../i18n/I18nProvider";
import { keyLabel, TONICS } from "../music/key";

const input = "rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm";

/**
 * The key of one bar: a tonic and a mode to choose.
 *
 * `value` is the key in force in the bar, and `before` the one it would have without a mark. A bar with a key mark of its own (`marked`) shows it normally;
 * one that inherits the key from the mark before it shows that dimmed, and choosing a tonic there puts
 * a mark on this bar. Choosing the first option ("same as before", or "no key" where nothing comes before)
 * removes the mark.
 */
export function KeyField({
  value,
  before,
  marked,
  label,
  onChange,
}: {
  value: Key | null;
  /** The key the bar would have without a mark of its own (that of the bar before): what the first option stands for. */
  before: Key | null;
  marked: boolean;
  label: string;
  onChange: (key: Key | null) => void;
}) {
  const t = useT();
  const own = marked ? value : null;
  const tonics: readonly string[] = own && !TONICS.some((t) => t === own.tonic) ? [...TONICS, own.tonic] : TONICS;
  return (
    <span className="flex items-center gap-1" title={marked ? t("key.markTitle") : t("key.inheritedTitle")}>
      <select
        aria-label={t("key.tonic", { label })}
        value={own?.tonic ?? ""}
        onChange={(e) => onChange(e.target.value ? { tonic: e.target.value, mode: own?.mode ?? value?.mode ?? "major" } : null)}
        className={`${input} ${marked ? "text-zinc-100" : "text-zinc-500"}`}
      >
        <option value="">{before ? `↳ ${keyLabel(before, t)}` : t("key.none")}</option>
        {tonics.map((tonic) => (
          <option key={tonic} value={tonic}>
            {tonic}
          </option>
        ))}
      </select>
      <select
        aria-label={t("key.mode", { label })}
        value={own?.mode ?? "major"}
        disabled={own === null}
        onChange={(e) => own && onChange({ ...own, mode: e.target.value as Mode })}
        className={`${input} text-zinc-100 disabled:opacity-40`}
      >
        <option value="major">{t("key.major")}</option>
        <option value="minor">{t("key.minor")}</option>
      </select>
    </span>
  );
}
