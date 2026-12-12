import type { Swing } from "../api/types";
import { useT } from "../i18n/I18nProvider";
import { english, type MessageKey, type Translate } from "../i18n/translate";

const input = "rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm";

const PRESETS: readonly { value: string; label: MessageKey; swing: Swing }[] = [
  { value: "straight", label: "swing.straight", swing: { amount: 0.5, unit: "eighth" } },
  { value: "eighth:0.58", label: "swing.eighth.light", swing: { amount: 0.58, unit: "eighth" } },
  { value: "eighth:0.667", label: "swing.eighth.triplet", swing: { amount: 2 / 3, unit: "eighth" } },
  { value: "eighth:0.75", label: "swing.eighth.hard", swing: { amount: 0.75, unit: "eighth" } },
  { value: "sixteenth:0.58", label: "swing.sixteenth.light", swing: { amount: 0.58, unit: "sixteenth" } },
  { value: "sixteenth:0.667", label: "swing.sixteenth.triplet", swing: { amount: 2 / 3, unit: "sixteenth" } },
  { value: "sixteenth:0.75", label: "swing.sixteenth.hard", swing: { amount: 0.75, unit: "sixteenth" } },
];

const near = (a: number, b: number) => Math.abs(a - b) < 0.005;

/** The preset a swing is (straight whatever the unit), if it is one. */
const presetOf = (swing: Swing) =>
  PRESETS.find((p) => (near(swing.amount, 0.5) ? p.swing.amount === 0.5 : p.swing.unit === swing.unit && near(p.swing.amount, swing.amount)));

/** "straight", "swung eighths, triplet (2:1)", or "swung sixteenths, 63%" for one that is none of the presets. */
export const describeSwing = (swing: Swing, t: Translate = english): string => {
  const preset = presetOf(swing);
  return preset
    ? t(preset.label)
    : t(swing.unit === "sixteenth" ? "swing.custom.sixteenth" : "swing.custom.eighth", { percent: Math.round(swing.amount * 100) });
};

/**
 * The swing feel of one bar, to choose.
 *
 * `value` is the swing in force in the bar, and `before` the one it would have without a mark. A bar with a
 * mark of its own (`marked`) shows it normally; one that inherits shows that dimmed, and choosing a swing
 * there puts a mark on this bar. The first option removes the mark ("same as before", or "straight" where
 * nothing comes before). To end a swing, mark "straight".
 */
export function SwingField({
  value,
  before,
  marked,
  label,
  onChange,
}: {
  value: Swing;
  before: Swing | null;
  marked: boolean;
  label: string;
  onChange: (swing: Swing | null) => void;
}) {
  const t = useT();
  const preset = marked ? presetOf(value) : undefined;
  return (
    <select
      aria-label={label}
      value={marked ? (preset?.value ?? "custom") : ""}
      title={marked ? t("swing.markTitle") : t("swing.inheritedTitle")}
      onChange={(e) => onChange(PRESETS.find((p) => p.value === e.target.value)?.swing ?? null)}
      className={`${input} min-w-0 max-w-[16rem] ${marked ? "text-zinc-100" : "text-zinc-500"}`}
    >
      <option value="">{before ? `↳ ${describeSwing(before, t)}` : t("swing.straight")}</option>
      {marked && !preset && <option value="custom">{describeSwing(value, t)}</option>}
      {PRESETS.map((p) => (
        <option key={p.value} value={p.value}>
          {t(p.label)}
        </option>
      ))}
    </select>
  );
}
