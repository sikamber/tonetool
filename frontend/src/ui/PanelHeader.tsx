import type { ReactNode } from "react";
import { SettingsMenu } from "./SettingsMenu";

/** The title of a panel, with its settings menu (a gear) at the right if it has settings (`children`). */
export function PanelHeader({ title, settingsLabel, children }: { title: string; settingsLabel?: string; children?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <h3 className="text-sm font-medium uppercase tracking-wide text-zinc-400">{title}</h3>
      {children && <SettingsMenu label={settingsLabel!}>{children}</SettingsMenu>}
    </div>
  );
}
