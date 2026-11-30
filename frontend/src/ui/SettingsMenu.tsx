import type { ReactNode } from "react";
import { GearIcon } from "./icons";
import { Popup } from "./Popup";

/**
 * A gear button that opens a small menu of settings under it, for the top right of a panel. `label`
 * names the menu for screen readers ("Piano roll settings").
 */
export function SettingsMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popup
      label={label}
      buttonClass="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 aria-expanded:bg-zinc-800 aria-expanded:text-zinc-100"
      panelClass="w-56 space-y-2 p-3"
      button={
        <GearIcon />
      }
    >
      {children}
    </Popup>
  );
}

/** One yes/no setting in a `SettingsMenu`. */
export function CheckSetting({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
