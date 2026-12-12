import { useEffect, useState } from "react";
import { useT } from "../i18n/I18nProvider";

const input = "rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm";

/** A tempo as people write it: whole numbers plainly, otherwise at most two decimals. */
const show = (bpm: number): string => String(Math.round(bpm * 100) / 100);

/**
 * The tempo of one bar, in quarter-note beats per minute, as a number to edit.
 *
 * `value` is what the bar plays at. A bar with a tempo mark of its own (`marked`) shows it normally;
 * one that inherits its tempo from the mark before it shows that dimmed, and typing a number there
 * puts a mark on this bar. Emptying a mark removes it (`onChange(null)`), unless `required`, as for the
 * first bar. Only valid numbers are passed on; the field turns red until it holds one.
 */
export function TempoField({
  value,
  marked,
  required = false,
  label,
  onChange,
}: {
  value: number;
  marked: boolean;
  required?: boolean;
  label: string;
  onChange: (tempo: number | null) => void;
}) {
  const t = useT();
  const [text, setText] = useState(show(value));
  const [focused, setFocused] = useState(false);
  const trimmed = text.trim();
  const parsed = trimmed === "" ? null : Number(trimmed);
  const valid = parsed === null ? !required : Number.isFinite(parsed) && parsed > 0;

  // Follow changes that did not come from typing here (another bar's mark, a revert), but never
  // under the user's hands.
  useEffect(() => {
    if (!focused) setText(show(value));
  }, [value, focused]);

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      aria-invalid={!valid}
      value={text}
      title={marked ? t("tempo.markTitle") : t("tempo.inheritedTitle")}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChange={(e) => {
        setText(e.target.value);
        const next = e.target.value.trim();
        if (next === "") {
          if (!required && marked) onChange(null);
        } else if (Number.isFinite(Number(next)) && Number(next) > 0) {
          onChange(Number(next));
        }
      }}
      className={`${input} w-20 ${valid ? "" : "border-red-400"} ${marked ? "text-zinc-100" : "text-zinc-500"}`}
    />
  );
}
