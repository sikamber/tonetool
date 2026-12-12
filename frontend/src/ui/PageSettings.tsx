import { LanguageSelect } from "../i18n/LanguageSelect";
import { useT } from "../i18n/I18nProvider";
import { PLAYBACK_PANELS } from "./panels";
import { useSettings } from "./settings";
import { CheckSetting, SettingsMenu } from "./SettingsMenu";

/** Which panels of the player page are shown, by panel id: every one until it is turned off. */
export function useShownPanels() {
  return useSettings<Record<string, boolean>>("tonetool.panels", Object.fromEntries(PLAYBACK_PANELS.map((p) => [p.id, true])));
}

/** The settings of the player page as a whole: which panels are on it, and the language. */
export function PageSettings({ shown, change }: { shown: Record<string, boolean>; change: (patch: Record<string, boolean>) => void }) {
  const t = useT();
  return (
    <SettingsMenu label={t("page.settings")}>
      {PLAYBACK_PANELS.map((panel) => (
        <CheckSetting key={panel.id} label={t(panel.showLabel)} checked={shown[panel.id]!} onChange={(checked) => change({ [panel.id]: checked })} />
      ))}
      <LanguageSelect className="justify-between" />
    </SettingsMenu>
  );
}
