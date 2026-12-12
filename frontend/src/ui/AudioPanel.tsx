import { useState } from "react";
import { ApiError } from "../api/client";
import { useRecordingChanges } from "../api/hooks";
import type { Piece } from "../api/types";
import { useT } from "../i18n/I18nProvider";
import { AUDIO_FILES, buttonClass, FilePicker } from "./FilePicker";

/** The recording's speed as a percentage of the piece's tempo marks: whole numbers plainly, otherwise two decimals at most. */
const MAX_LEVEL_PERCENT = 400; // as the server's MAX_AUDIO_GAIN

const showPercent = (scale: number | null | undefined): string => String(Math.round((scale ?? 1) * 10000) / 100);

/** A level as a percentage, as people write it. */
const showLevel = (gain: number | undefined): string => String(Math.round((gain ?? 1) * 10000) / 100);

/** Seconds as people write them: at most three decimals, no trailing zeros. */
const show = (seconds: number): string => String(Math.round(seconds * 1000) / 1000);

/**
 * A piece's recording: add, replace or remove it, and say where the first bar begins in it. Changes go to the
 * server at once (the recording is a file, not part of the draft of the piece's other edits). Play the piece
 * to hear whether the offset is right.
 */
export function AudioPanel({ pieceId, piece, editable }: { pieceId: string; piece: Piece; editable: boolean }) {
  const t = useT();
  const changes = useRecordingChanges(pieceId);
  const audio = piece.audio ?? null;
  const [text, setText] = useState(show(audio?.offset_sec ?? 0));
  const [levelText, setLevelText] = useState(showLevel(audio?.gain));
  const [speedText, setSpeedText] = useState(showPercent(audio?.tempo_scale));
  const [file, setFile] = useState(audio?.filename ?? null);
  // another recording (or none) starts again from its offset
  if (file !== (audio?.filename ?? null)) {
    setFile(audio?.filename ?? null);
    setText(show(audio?.offset_sec ?? 0));
    setSpeedText(showPercent(audio?.tempo_scale));
    setLevelText(showLevel(audio?.gain));
  }
  const level = Number(levelText.trim());
  const levelValid = levelText.trim() !== "" && Number.isFinite(level) && level >= 0 && level <= MAX_LEVEL_PERCENT;
  const parsed = Number(text.trim());
  const valid = text.trim() !== "" && Number.isFinite(parsed);
  const percent = Number(speedText.trim());
  const speedValid = speedText.trim() !== "" && Number.isFinite(percent) && percent > 0 && percent <= 1000;
  const tempoScale = percent === 100 ? null : percent / 100; // 100 % is the same as not saying
  const changed =
    audio !== null && valid && speedValid && levelValid && (level / 100 !== audio.gain || parsed !== audio.offset_sec || tempoScale !== (audio.tempo_scale === 1 ? null : (audio.tempo_scale ?? null)));
  const busy = changes.upload.isPending || changes.settings.isPending || changes.remove.isPending;
  const errors = [changes.upload.error, changes.settings.error, changes.remove.error].flatMap((e) =>
    e instanceof ApiError ? e.messages : e ? [e.message] : [],
  );

  return (
    <section className="space-y-2" aria-label={t("audio.title")}>
      <h4 className="text-sm font-medium text-zinc-300">{t("audio.title")}</h4>
      {!editable && <p className="text-xs text-zinc-500">{t("audio.linked")}</p>}
      {editable && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-zinc-300" title={t("audio.levelHint")}>
            {t("audio.level")}
            <input
              type="text"
              inputMode="decimal"
              value={levelText}
              aria-invalid={!levelValid}
              onChange={(e) => setLevelText(e.target.value)}
              className="w-20 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm aria-[invalid=true]:border-red-400"
            />
            <span className="text-xs text-zinc-400">%</span>
          </label>
          <FilePicker
            className={buttonClass}
            accept={AUDIO_FILES}
            disabled={busy || !levelValid}
            onFiles={([picked]) => changes.upload.mutate({ file: picked!, gain: level / 100 })}
          >
            {changes.upload.isPending ? t("audio.uploading") : audio ? t("audio.replace") : t("audio.add")}
          </FilePicker>
          {audio && (
            <>
              <label className="flex items-center gap-2 text-sm text-zinc-300" title={t("audio.offsetHint")}>
                {t("audio.offset")}
                <input
                  type="text"
                  inputMode="decimal"
                  value={text}
                  aria-invalid={!valid}
                  onChange={(e) => setText(e.target.value)}
                  className="w-24 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm aria-[invalid=true]:border-red-400"
                />
                <span className="text-xs text-zinc-400">{t("audio.offsetUnit")}</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-zinc-300" title={t("audio.speedHint")}>
                {t("audio.speed")}
                <input
                  type="text"
                  inputMode="decimal"
                  value={speedText}
                  aria-invalid={!speedValid}
                  onChange={(e) => setSpeedText(e.target.value)}
                  className="w-20 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm aria-[invalid=true]:border-red-400"
                />
                <span className="text-xs text-zinc-400">%</span>
              </label>
              <button
                type="button"
                className={buttonClass}
                disabled={busy || !changed}
                onClick={() => changes.settings.mutate({ offset_sec: parsed, tempo_scale: tempoScale, gain: level / 100 })}
              >
                {t("audio.save")}
              </button>
              <button
                type="button"
                className={`${buttonClass} hover:border-red-400 hover:text-red-300`}
                disabled={busy}
                onClick={() => confirm(t("audio.confirmRemove", { title: piece.title })) && changes.remove.mutate()}
              >
                {t("audio.remove")}
              </button>
            </>
          )}
        </div>
      )}
      {editable && !audio && <p className="text-xs text-zinc-500">{t("audio.none")}</p>}
      {editable && audio && <p className="text-xs text-zinc-500">{t("audio.offsetHint")}</p>}
      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 text-sm text-red-400">
          {errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
