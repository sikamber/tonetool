import { useState, type ReactNode } from "react";
import type { PieceSummary } from "../api/types";
import { LanguageSelect } from "../i18n/LanguageSelect";
import { useT } from "../i18n/I18nProvider";
import { VoiceType } from "../music/voiceType";
import { useMixChoice } from "./mixChoice";
import { PieceList } from "./PieceList";
import { defaultVoice, NO_VOICE_TYPE } from "./voiceChoice";
import { MIX_SHORTCUTS } from "./VoiceMixer";

const chip = (selected: boolean): string =>
  `rounded-full border px-3 py-1.5 text-sm ${selected ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-zinc-500 text-zinc-100 hover:border-zinc-300 hover:bg-zinc-800"}`;

/** One of the choices of the start page, under its heading. */
function Choice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-medium uppercase tracking-wide text-zinc-400">{title}</h3>
      {children}
    </section>
  );
}

/**
 * The start page: the song, what the person sings, the mix to hear it in and the language, all at once, and a
 * button that starts. The voice type and the mix are remembered. The song's own parts are shown with the one
 * that goes with the voice type marked (see `defaultVoice`); choosing another one is remembered for the song.
 */
export function StartPage({
  pieces,
  onStart,
  voiceType,
  onVoiceType,
}: {
  pieces: PieceSummary[];
  /** Open a piece; `trackId` is a part the person chose for it, or null for its default. */
  onStart: (pieceId: string, trackId: string | null) => void;
  voiceType: string;
  onVoiceType: (code: string) => void;
}) {
  const t = useT();
  const [mix, setMix] = useMixChoice();
  const [pieceId, setPieceId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null); // a part chosen by hand for the song
  const piece = pieces.find((p) => p.id === pieceId) ?? null;
  const voice = piece && (picked ?? defaultVoice(piece, voiceType));
  const label = piece?.tracks.find((track) => track.id === voice)?.label;

  const choosePiece = (id: string) => {
    setPieceId(id);
    setPicked(null);
  };
  const chooseType = (code: string) => {
    onVoiceType(code);
    setPicked(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <LanguageSelect />
      </div>
      <Choice title={t("start.song")}>
        {/* scrolls by itself, so that a large library does not push the rest off the screen */}
        <div className="max-h-[40vh] overflow-y-auto">
          <PieceList compact pieces={pieces} selectedId={pieceId} onSelect={choosePiece} />
        </div>
      </Choice>
      <Choice title={t("voiceType.label")}>
        <div role="group" aria-label={t("voiceType.label")} className="flex flex-wrap items-center gap-2">
          {/* a column for each kind of voice, high to low, with the 1s over the 2s */}
          <div className="grid grid-flow-col grid-cols-4 grid-rows-2 gap-2">
            {VoiceType.ALL.map((v) => (
              <button key={v.code} type="button" aria-pressed={v.code === voiceType} className={chip(v.code === voiceType)} onClick={() => chooseType(v.code)}>
                {v.code}
              </button>
            ))}
          </div>
          <button type="button" aria-pressed={voiceType === NO_VOICE_TYPE} className={chip(voiceType === NO_VOICE_TYPE)} onClick={() => chooseType(NO_VOICE_TYPE)}>
            {t("voiceType.none")}
          </button>
        </div>
      </Choice>
      {piece && (
        <Choice title={t("start.part")}>
          <div role="group" aria-label={t("start.part")} className="flex flex-wrap gap-2">
            {piece.tracks.map((track) => (
              <button key={track.id} type="button" aria-pressed={track.id === voice} className={chip(track.id === voice)} onClick={() => setPicked(track.id)}>
                {track.label}
              </button>
            ))}
          </div>
        </Choice>
      )}
      <Choice title={t("start.mix")}>
        <div role="group" aria-label={t("start.mix")} className="flex flex-wrap gap-2">
          {MIX_SHORTCUTS.map((kind) => (
            <button key={kind} type="button" aria-pressed={kind === mix} className={chip(kind === mix)} onClick={() => setMix(kind)}>
              {t(`mix.${kind}`)}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-zinc-500">{t(`mix.${mix}.hint`, { voice: label ?? t("start.yourPart") })}</p>
      </Choice>
      <div>
        <button
          type="button"
          disabled={!piece || !voice}
          onClick={() => onStart(piece!.id, picked)}
          className="w-full rounded-lg bg-amber-400 px-4 py-3 font-medium text-zinc-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t("start.start")}
        </button>
        {(!piece || !voice) && <p className="mt-2 text-center text-xs text-zinc-500">{piece ? t("start.needPart") : t("start.needSong")}</p>}
      </div>
    </div>
  );
}
