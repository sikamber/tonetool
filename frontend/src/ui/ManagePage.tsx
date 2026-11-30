import { useState } from "react";
import { ApiError } from "../api/client";
import { useDeletePiece, useImportPieceFiles, usePiece, usePieces, useReplaceScore } from "../api/hooks";
import type { Piece, PieceSummary } from "../api/types";
import { PieceFiles, type ImportOutcome } from "../export/pieceFiles";
import { downloadFile, type ExportedFile } from "../export/practiceExporter";
import { PieceDraft } from "../music/pieceDraft";
import { EditPanel } from "./EditPanel";
import { buttonClass, FilePicker, PIECE_FILES } from "./FilePicker";
import { ImportButton } from "./ImportButton";
import { PieceList } from "./PieceList";
import { hrefForRoute, navigate } from "./route";

/** Importing, editing and deleting pieces: kept apart from the player, which only plays them. */
export function ManagePage({ pieceId }: { pieceId: string | null }) {
  const pieces = usePieces();
  const go = (id: string | null) => navigate({ page: "manage", pieceId: id });
  // A hash can name a piece that no longer exists: ignore it.
  const current = pieces.data?.find((p) => p.id === pieceId && p.error == null) ?? null;

  return (
    <>
      <h2 className="mb-4 text-xl font-medium">Manage library</h2>
      {pieces.isPending && <p className="text-zinc-400">Loading pieces…</p>}
      {pieces.isError && <p className="text-red-400">Could not load pieces: {pieces.error.message}</p>}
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

/** What importing piece files did, for the page to show. */
function ImportReport({ outcomes, problems }: { outcomes: readonly ImportOutcome[]; problems: readonly string[] }) {
  const count = (result: ImportOutcome["result"]) => outcomes.filter((o) => o.result === result).length;
  if (outcomes.length === 0 && problems.length === 0) return null;
  return (
    <div role="status" className="space-y-1 text-sm">
      {outcomes.length > 0 && (
        <p className="text-zinc-300">
          {count("created")} added, {count("updated")} replaced{count("failed") > 0 ? `, ${count("failed")} failed` : ""}.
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
            ⚠ Left out: {problem}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Piece files for the whole library: export it as a zip, and import files or zips (replacing pieces that have the same id). */
function LibraryFiles({ pieces }: { pieces: PieceSummary[] }) {
  const download = useDownload();
  const [skipped, setSkipped] = useState<string[]>([]);
  const importFiles = useImportPieceFiles();
  const [problems, setProblems] = useState<string[]>([]);

  const importChosen = async (files: File[]) => {
    importFiles.reset();
    const read = await PieceFiles.readUploads(files);
    setProblems(read.problems);
    const known = new Set(pieces.map((p) => p.id));
    const replaced = read.uploads.filter((u) => known.has(u.id)).map((u) => u.id);
    if (read.uploads.length === 0) return;
    if (replaced.length > 0) {
      const shown = replaced.slice(0, 8).join(", ") + (replaced.length > 8 ? `, and ${replaced.length - 8} more` : "");
      const question = `${read.uploads.length} piece file(s) to import. ${replaced.length} would replace a piece that is already there: ${shown}. The previous version of each is kept as piece.json.bak. Continue?`;
      if (!confirm(question)) return;
    }
    importFiles.mutate(read.uploads);
  };

  const exportAll = () =>
    download.run("Exporting…", async () => {
      const { file, skipped } = await new PieceFiles().exportLibrary(pieces, (done, total) =>
        download.setStatus(`Exporting ${Math.min(done + 1, total)} of ${total}…`),
      );
      setSkipped(skipped);
      return file;
    });

  return (
    <section className="mb-8 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClass} disabled={download.busy || pieces.length === 0} onClick={exportAll}>
          Export library…
        </button>
        <FilePicker className={buttonClass} accept={PIECE_FILES} multiple disabled={importFiles.isPending} onFiles={(files) => void importChosen(files)}>
          {importFiles.isPending ? "Importing…" : "Import piece files…"}
        </FilePicker>
        <span role="status" className="text-sm text-zinc-400">
          {download.status}
        </span>
        {download.error && <span className="text-sm text-red-400">Export failed: {download.error}</span>}
      </div>
      <p className="text-xs text-zinc-500">
        Export: one JSON file per piece in a zip, named by piece id. Import: such files, or a zip of them; a file replaces the
        piece with the same id (the name without .piece.json) and otherwise adds a new one.
      </p>
      <ImportReport outcomes={importFiles.data ?? []} problems={problems} />
      {skipped.length > 0 && (
        <ul className="text-xs text-amber-300/80">
          {skipped.map((line) => (
            <li key={line}>⚠ Left out, could not be read: {line}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PieceEditor({ summary, onDeleted }: { summary: PieceSummary; onDeleted: () => void }) {
  const piece = usePiece(summary.id);
  if (piece.isPending) return <p className="text-zinc-400">Loading…</p>;
  if (piece.isError) return <p className="text-red-400">Could not load piece: {piece.error.message}</p>;
  return <PieceEditorBody piece={piece.data} summary={summary} onDeleted={onDeleted} />;
}

function PieceEditorBody({ piece, summary, onDeleted }: { piece: Piece; summary: PieceSummary; onDeleted: () => void }) {
  const [draft, setDraft] = useState(() => PieceDraft.from(piece));
  // When the stored piece changes (saved, or its score replaced) the draft starts again from it.
  if (draft.saved !== piece) setDraft(PieceDraft.from(piece));

  const replace = useReplaceScore(summary.id);
  const importFile = useImportPieceFiles();
  const remove = useDeletePiece(summary.id);
  const download = useDownload();
  const messages = [replace.error, remove.error].flatMap((e) => (e instanceof ApiError ? e.messages : e ? [e.message] : []));

  const confirmReplace = (file: File) => {
    const warning = draft.dirty ? "You have unsaved changes; they will be lost. " : "";
    if (confirm(`${warning}Replace this piece's score with ${file.name}? Sections, title and voice labels are kept.`)) {
      replace.mutate(file);
    }
  };

  const confirmReplaceFromFile = async ([file]: File[]) => {
    importFile.reset();
    const warning = draft.dirty ? "You have unsaved changes; they will be lost. " : "";
    if (!confirm(`${warning}Replace this whole piece with the contents of ${file!.name}? The previous version is kept as piece.json.bak.`)) return;
    importFile.mutate([{ id: summary.id, name: file!.name, file: file! }]);
  };
  const fileOutcome = importFile.data?.[0];

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-medium">{summary.title}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <a href={hrefForRoute({ page: "player", pieceId: summary.id })} className={buttonClass}>
            Play
          </a>
          <button
            type="button"
            className={buttonClass}
            disabled={download.busy}
            onClick={() => download.run("Exporting…", () => new PieceFiles().exportPiece(summary.id))}
          >
            Export JSON
          </button>
          <FilePicker className={buttonClass} accept=".json" disabled={importFile.isPending} onFiles={(files) => void confirmReplaceFromFile(files)}>
            {importFile.isPending ? "Replacing…" : "Replace from JSON…"}
          </FilePicker>
          <FilePicker className={buttonClass} disabled={replace.isPending} onFiles={([file]) => confirmReplace(file!)}>
            {replace.isPending ? "Reading score…" : "Replace score…"}
          </FilePicker>
          {summary.origin === "library" && (
            <button
              type="button"
              disabled={remove.isPending}
              className={`${buttonClass} hover:border-red-400 hover:text-red-300`}
              onClick={() => {
                if (confirm(`Delete "${summary.title}"? It is moved to the library's .trash folder.`)) {
                  remove.mutate(undefined, { onSuccess: onDeleted });
                }
              }}
            >
              Delete
            </button>
          )}
        </div>
      </div>
      {fileOutcome?.result === "failed" && <p role="alert" className="text-sm text-red-400">{fileOutcome.message}</p>}
      {download.error && <p role="alert" className="text-sm text-red-400">Export failed: {download.error}</p>}
      {messages.length > 0 && (
        <ul role="alert" className="space-y-1 text-sm text-red-400">
          {messages.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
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
