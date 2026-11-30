import type { ReactNode } from "react";
import { SettingsMenu } from "./SettingsMenu";

/**
 * The title of a panel with its settings menu (a gear) at the right. `open` is whether the panel shows its
 * body: a panel that is hidden keeps this header, so that its settings (and the way to show it again) stay.
 */
export function PanelHeader({
  title,
  settingsLabel,
  open,
  children,
}: {
  title: string;
  settingsLabel: string;
  open: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`flex items-center justify-between gap-3 ${open ? "mb-2" : ""}`}>
      <h3 className="text-sm font-medium uppercase tracking-wide text-zinc-400">{title}</h3>
      <SettingsMenu label={settingsLabel}>{children}</SettingsMenu>
    </div>
  );
}
