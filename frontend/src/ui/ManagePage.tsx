import { useState } from "react";
import { ApiError } from "../api/client";
import { useDeletePiece, useImportPieceFiles, usePiece, usePieces, useReplaceScore } from "../api/hooks";
import { useT } from "../i18n/I18nProvider";
import type { Piece, PieceSummary } from "../api/types";
import { PieceFiles, type ImportOutcome } from "../export/pieceFiles";
import type { AudioFormat } from "../export/encoders";
import { downloadFile, PracticeExporter, type ExportedFile } from "../export/practiceExporter";
import { PieceDraft } from "../music/pieceDraft";
import { AudioPanel } from "./AudioPanel";
import { EditPanel } from "./EditPanel";
import { buttonClass, FilePicker, PIECE_FILES } from "./FilePicker";
import { JsonEditor } from "./JsonEditor";
import { ImportButton } from "./ImportButton";
import { PieceList } from "./PieceList";
import { hrefForRoute, navigate } from "./route";

/** Importing, editing and deleting pieces: kept apart from the player, which only plays them. */
export function ManagePage({ pieceId }: { pieceId: string | null }) {
  const t = useT();
  const pieces = usePieces();
  const go = (id: string | null) => navigate({ page: "manage", pieceId: id });
  // A hash can name a piece that no longer exists: ignore it.
  const current = pieces.data?.find((p) => p.id === pieceId && p.error == null) ?? null;

  return (
    <>
      <h2 className="mb-4 text-xl font-medium">{t("manage.title")}</h2>
      {pieces.isPending && <p className="text-zinc-400">{t("app.loadingPieces")}</p>}
      {pieces.isError && <p className="text-red-400">{t("app.piecesError", { message: pieces.error.message })}</p>}
      {pieces.data && <PieceList pieces={pieces.data} selectedId={current?.id ?? null} onSelect={go} />}
      {pieces.data && <ImportButton onImported={go} />}
      {pieces.data && <LibraryFiles pieces={pieces.data} />}
      {current && <PieceEditor key={current.id} summary={current} onDeleted={() => go(null)} />}
    </>
  );
}

/** Runs a download job, reporting what it is doing and what went wrong. */
function useDownload() {
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (label: string, job: () => Promise<ExportedFile | null>) => {
    setError(null);
    setStatus(label);
    try {
      const file = await job();
      if (file) downloadFile(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStatus(null);
    }
  };
  return { status, error, busy: status !== null, run, setStatus };
}

/** Download the practice set of a piece: a zip with the tutti and the mixes of every voice. */
function PracticeSetDownload({ piece, pieceId }: { piece: Piece; pieceId: string }) {
  const t = useT();
  const download = useDownload();
  const [format, setFormat] = useState<AudioFormat>("mp3");

  const run = () =>
    download.run(t("export.rendering"), () =>
      new PracticeExporter(piece, pieceId).zip(format, (done, total, name) =>
        download.setStatus(done < total ? t("export.progress", { done: done + 1, total, name }) : t("export.zipping")),
      ),
    );

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClass} disabled={download.busy} onClick={run}>
          {t("export.practiceSet")}
        </button>
        <label className="flex items-center gap-2 text-sm text-zinc-400">
          {t("export.format")}
          <select
            value={format}
            disabled={download.busy}
            onChange={(e) => setFormat(e.target.value as AudioFormat)}
            className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1"
          >
            <option value="mp3">MP3</option>
            <option value="wav">{t("export.wav")}</option>
          </select>
        </label>
        <span role="status" className="text-sm text-zinc-400">
          {download.status}
        </span>
        {download.error && <span className="text-sm text-red-400">{t("export.failed", { message: download.error })}</span>}
      </div>
      <p className="text-xs text-zinc-500">{t("manage.practiceHelp")}</p>
    </section>
  );
}

/** What importing piece files did, for the page to show. */
function ImportReport({ outcomes, problems }: { outcomes: readonly ImportOutcome[]; problems: readonly string[] }) {
  const t = useT();
  const count = (result: ImportOutcome["result"]) => outcomes.filter((o) => o.result === result).length;
  if (outcomes.length === 0 && problems.length === 0) return null;
  return (
    <div role="status" className="space-y-1 text-sm">
      {outcomes.length > 0 && (
        <p className="text-zinc-300">
          {t("manage.report", {
            created: count("created"),
            updated: count("updated"),
            failed: count("failed") > 0 ? t("manage.reportFailed", { count: count("failed") }) : "",
          })}
        </p>
      )}
      <ul className="space-y-0.5 text-xs">
        {outcomes
          .filter((o) => o.result === "failed")
          .map((o) => (
            <li key={o.id} className="text-red-400">
              {o.id}: {o.message}
            </li>
          ))}
        {problems.map((problem) => (
          <li key={problem} className="text-amber-300/80">
            {t("manage.leftOut", { problem })}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Piece files for the whole library: export it as a zip, and import files or zips (replacing pieces that have the same id). */
function LibraryFiles({ pieces }: { pieces: PieceSummary[] }) {
  const t = useT();
  const download = useDownload();
  const [skipped, setSkipped] = useState<string[]>([]);
  const importFiles = useImportPieceFiles();
  const [problems, setProblems] = useState<string[]>([]);

  const importChosen = async (files: File[]) => {
    importFiles.reset();
    const read = await PieceFiles.readUploads(files, t);
    setProblems(read.problems);
    const known = new Set(pieces.map((p) => p.id));
    const replaced = read.uploads.filter((u) => known.has(u.id)).map((u) => u.id);
    if (read.uploads.length === 0) return;
    if (replaced.length > 0) {
      const shown = replaced.slice(0, 8).join(", ") + (replaced.length > 8 ? `, ${t("manage.confirmMany", { count: replaced.length - 8 })}` : "");
      const question = t("manage.confirmImport", { total: read.uploads.length, replaced: replaced.length, names: shown });
      if (!confirm(question)) return;
    }
    importFiles.mutate(read.uploads);
  };

  const exportAll = () =>
    download.run(t("manage.exporting"), async () => {
      const { file, skipped } = await new PieceFiles().exportLibrary(pieces, (done, total) =>
        download.setStatus(t("manage.exportingProgress", { done: Math.min(done + 1, total), total })),
      );
      setSkipped(skipped);
      return file;
    });

  return (
    <section className="mb-8 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClass} disabled={download.busy || pieces.length === 0} onClick={exportAll}>
          {t("manage.exportLibrary")}
        </button>
        <FilePicker className={buttonClass} accept={PIECE_FILES} multiple disabled={importFiles.isPending} onFiles={(files) => void importChosen(files)}>
          {importFiles.isPending ? t("manage.importing") : t("manage.importFiles")}
        </FilePicker>
        <span role="status" className="text-sm text-zinc-400">
          {download.status}
        </span>
        {download.error && <span className="text-sm text-red-400">{t("export.failed", { message: download.error })}</span>}
      </div>
      <p className="text-xs text-zinc-500">
        {t("manage.filesHelp")}
      </p>
      <ImportReport outcomes={importFiles.data ?? []} problems={problems} />
      {skipped.length > 0 && (
        <ul className="text-xs text-amber-300/80">
          {skipped.map((line) => (
            <li key={line}>{t("manage.leftOutUnreadable", { line })}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PieceEditor({ summary, onDeleted }: { summary: PieceSummary; onDeleted: () => void }) {
  const t = useT();
  const piece = usePiece(summary.id);
  if (piece.isPending) return <p className="text-zinc-400">{t("app.loading")}</p>;
  if (piece.isError) return <p className="text-red-400">{t("app.pieceError", { message: piece.error.message })}</p>;
  return <PieceEditorBody piece={piece.data} summary={summary} onDeleted={onDeleted} />;
}

function PieceEditorBody({ piece, summary, onDeleted }: { piece: Piece; summary: PieceSummary; onDeleted: () => void }) {
  const t = useT();
  const [draft, setDraft] = useState(() => PieceDraft.from(piece));
  const [editingJson, setEditingJson] = useState(false);
  // When the stored piece changes (saved, or its score replaced) the draft starts again from it, unless only its recording changed.
  if (draft.saved !== piece) setDraft(draft.followStored(piece));

  const replace = useReplaceScore(summary.id);
  const importFile = useImportPieceFiles();
  const remove = useDeletePiece(summary.id);
  const download = useDownload();
  const messages = [replace.error, remove.error].flatMap((e) => (e instanceof ApiError ? e.messages : e ? [e.message] : []));

  const confirmReplace = (file: File) => {
    const warning = draft.dirty ? t("manage.unsaved") : "";
    if (confirm(t("manage.confirmReplaceScore", { warning, file: file.name }))) {
      replace.mutate(file);
    }
  };

  const confirmReplaceFromFile = async ([file]: File[]) => {
    importFile.reset();
    const warning = draft.dirty ? t("manage.unsaved") : "";
    if (!confirm(t("manage.confirmReplaceJson", { warning, file: file!.name }))) return;
    importFile.mutate([{ id: summary.id, name: file!.name, file: file! }]);
  };
  const fileOutcome = importFile.data?.[0];

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-medium">{summary.title}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <a href={hrefForRoute({ page: "player", pieceId: summary.id })} className={buttonClass}>
            {t("manage.play")}
          </a>
          <button
            type="button"
            className={buttonClass}
            disabled={download.busy}
            onClick={() => download.run(t("manage.exporting"), () => new PieceFiles().exportPiece(summary.id))}
          >
            {t("manage.exportJson")}
          </button>
          <button type="button" className={buttonClass} aria-pressed={editingJson} onClick={() => setEditingJson(!editingJson)}>
            {t("manage.editJson")}
          </button>
          <FilePicker className={buttonClass} accept=".json" disabled={importFile.isPending} onFiles={(files) => void confirmReplaceFromFile(files)}>
            {importFile.isPending ? t("manage.replacing") : t("manage.replaceJson")}
          </FilePicker>
          <FilePicker className={buttonClass} disabled={replace.isPending} onFiles={([file]) => confirmReplace(file!)}>
            {replace.isPending ? t("manage.readingScoreShort") : t("manage.replaceScore")}
          </FilePicker>
          {summary.origin === "library" && (
            <button
              type="button"
              disabled={remove.isPending}
              className={`${buttonClass} hover:border-red-400 hover:text-red-300`}
              onClick={() => {
                if (confirm(t("manage.confirmDelete", { title: summary.title }))) {
                  remove.mutate(undefined, { onSuccess: onDeleted });
                }
              }}
            >
              {t("manage.delete")}
            </button>
          )}
        </div>
      </div>
      {fileOutcome?.result === "failed" && <p role="alert" className="text-sm text-red-400">{fileOutcome.message}</p>}
      {download.error && <p role="alert" className="text-sm text-red-400">{t("export.failed", { message: download.error })}</p>}
      {messages.length > 0 && (
        <ul role="alert" className="space-y-1 text-sm text-red-400">
          {messages.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      {editingJson && (
        <JsonEditor pieceId={summary.id} piece={piece} unsaved={draft.dirty} onClose={() => setEditingJson(false)} />
      )}
      <PracticeSetDownload piece={piece} pieceId={summary.id} />
      <AudioPanel pieceId={summary.id} piece={piece} editable={summary.origin === "library"} />
      <EditPanel pieceId={summary.id} draft={draft} onChange={setDraft} />
      {piece.warnings && piece.warnings.length > 0 && (
        <ul className="text-xs text-amber-300/80">
          {piece.warnings.map((w) => (
            <li key={w}>⚠ {w}</li>
          ))}
        </ul>
      )}
    </main>
  );
}
