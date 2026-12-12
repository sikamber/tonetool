import { useMemo, useState } from "react";
import type { Piece } from "../api/types";
import { useT } from "../i18n/I18nProvider";
import type { Player } from "../audio/player";
import { usePlayerState } from "../audio/hooks";
import type { AudioFormat } from "../export/encoders";
import { downloadFile, PracticeExporter, type ExportedFile } from "../export/practiceExporter";

/** Download the current mix, or the practice set (a zip of every voice): shown in a popup of the playback bar. */
export function ExportPanel({ piece, player }: { piece: Piece; player: Player }) {
  const t = useT();
  const state = usePlayerState(player);
  const exporter = useMemo(() => new PracticeExporter(piece, player.pieceId), [piece, player.pieceId]);
  const [format, setFormat] = useState<AudioFormat>("mp3");
  const [status, setStatus] = useState<string | null>(null); // non-null while working
  const [error, setError] = useState<string | null>(null);
  const busy = status !== null;

  const run = async (label: string, job: () => Promise<ExportedFile>) => {
    setError(null);
    setStatus(label);
    try {
      downloadFile(await job());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStatus(null);
    }
  };

  const button =
    "rounded-md border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:cursor-wait disabled:opacity-50";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy}
          className={button}
          onClick={() => run(t("export.rendering"), () => exporter.single(state, format))}
        >
          {t("export.currentMix")}
        </button>
        <button
          type="button"
          disabled={busy}
          className={button}
          onClick={() =>
            run(t("export.rendering"), () =>
              exporter.zip(format, (done, total, name) =>
                setStatus(done < total ? t("export.progress", { done: done + 1, total, name }) : t("export.zipping")),
              ),
            )
          }
        >
          {t("export.practiceSet")}
        </button>
        <label className="flex items-center gap-2 text-sm text-zinc-400">
          {t("export.format")}
          <select
            value={format}
            disabled={busy}
            onChange={(e) => setFormat(e.target.value as AudioFormat)}
            className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1"
          >
            <option value="mp3">MP3</option>
            <option value="wav">{t("export.wav")}</option>
          </select>
        </label>
        <span role="status" className="text-sm text-zinc-400">
          {status}
        </span>
        {error && <span className="text-sm text-red-400">{t("export.failed", { message: error })}</span>}
      </div>
      <p className="text-xs text-zinc-500">
        {t("export.help")}
      </p>
    </div>
  );
}
