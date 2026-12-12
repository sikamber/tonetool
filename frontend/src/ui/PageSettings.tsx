import { LanguageSelect } from "../i18n/LanguageSelect";
import { useT } from "../i18n/I18nProvider";
import { VoiceType } from "../music/voiceType";
import { PLAYBACK_PANELS } from "./panels";
import { hrefForRoute } from "./route";
import { useSettings } from "./settings";
import { CheckSetting, SettingsMenu } from "./SettingsMenu";
import { NO_VOICE_TYPE } from "./voiceChoice";

/** Which panels of the player page are shown, by panel id: every one until it is turned off. */
export function useShownPanels() {
  return useSettings<Record<string, boolean>>("tonetool.panels", Object.fromEntries(PLAYBACK_PANELS.map((p) => [p.id, true])));
}

/** The settings of the player page as a whole: which panels are on it, the voice type and the language, and the way back to the start page. */
export function PageSettings({
  shown,
  change,
  voiceType,
  onVoiceType,
}: {
  shown: Record<string, boolean>;
  change: (patch: Record<string, boolean>) => void;
  voiceType: string;
  onVoiceType: (code: string) => void;
}) {
  const t = useT();
  return (
    <SettingsMenu label={t("page.settings")}>
      {PLAYBACK_PANELS.map((panel) => (
        <CheckSetting key={panel.id} label={t(panel.showLabel)} checked={shown[panel.id]!} onChange={(checked) => change({ [panel.id]: checked })} />
      ))}
      <label className="flex items-center justify-between gap-2 text-sm text-zinc-400">
        {t("voiceType.label")}
        <select
          value={voiceType || NO_VOICE_TYPE}
          onChange={(e) => onVoiceType(e.target.value)}
          className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100"
        >
          <option value={NO_VOICE_TYPE}>{t("voiceType.none")}</option>
          {VoiceType.ALL.map((v) => (
            <option key={v.code} value={v.code}>
              {v.code}
            </option>
          ))}
        </select>
      </label>
      <LanguageSelect className="justify-between" />
      <a href={hrefForRoute({ page: "player", pieceId: null })} className="block text-sm text-zinc-400 underline hover:text-zinc-200">
        {t("nav.startPage")}
      </a>
    </SettingsMenu>
  );
}
