import type { Swing } from "../api/types";

const input = "rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm";

const PRESETS: readonly { value: string; label: string; swing: Swing }[] = [
  { value: "straight", label: "straight", swing: { amount: 0.5, unit: "eighth" } },
  { value: "eighth:0.58", label: "swung eighths, light", swing: { amount: 0.58, unit: "eighth" } },
  { value: "eighth:0.667", label: "swung eighths, triplet (2:1)", swing: { amount: 2 / 3, unit: "eighth" } },
  { value: "eighth:0.75", label: "swung eighths, hard (3:1)", swing: { amount: 0.75, unit: "eighth" } },
  { value: "sixteenth:0.58", label: "swung sixteenths, light", swing: { amount: 0.58, unit: "sixteenth" } },
  { value: "sixteenth:0.667", label: "swung sixteenths, triplet (2:1)", swing: { amount: 2 / 3, unit: "sixteenth" } },
  { value: "sixteenth:0.75", label: "swung sixteenths, hard (3:1)", swing: { amount: 0.75, unit: "sixteenth" } },
];

const near = (a: number, b: number) => Math.abs(a - b) < 0.005;

/** The preset a swing is (straight whatever the unit), if it is one. */
const presetOf = (swing: Swing) =>
  PRESETS.find((p) => (near(swing.amount, 0.5) ? p.swing.amount === 0.5 : p.swing.unit === swing.unit && near(p.swing.amount, swing.amount)));

/** "straight", "swung eighths, triplet (2:1)", or "swung sixteenths, 63%" for one that is none of the presets. */
export const describeSwing = (swing: Swing): string =>
  presetOf(swing)?.label ?? `swung ${swing.unit}s, ${Math.round(swing.amount * 100)}%`;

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
  const preset = marked ? presetOf(value) : undefined;
  return (
    <select
      aria-label={label}
      value={marked ? (preset?.value ?? "custom") : ""}
      title={marked ? "A swing mark on this bar" : "Inherited from the mark before; choose a swing to put a mark here"}
      onChange={(e) => onChange(PRESETS.find((p) => p.value === e.target.value)?.swing ?? null)}
      className={`${input} min-w-0 max-w-[16rem] ${marked ? "text-zinc-100" : "text-zinc-500"}`}
    >
      <option value="">{before ? `↳ ${describeSwing(before)}` : "straight"}</option>
      {marked && !preset && <option value="custom">{describeSwing(value)}</option>}
      {PRESETS.map((p) => (
        <option key={p.value} value={p.value}>
          {p.label}
        </option>
      ))}
    </select>
  );
}
