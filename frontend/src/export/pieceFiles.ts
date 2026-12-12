import { unzipSync, zipSync } from "fflate";
import { api } from "../api/client";
import type { Piece, PieceSummary } from "../api/types";
import { english, type Translate } from "../i18n/translate";
import { MIME } from "./encoders";
import type { ExportedFile } from "./practiceExporter";

/** What a whole-library export left out, and why. */
export interface LibraryExport {
  file: ExportedFile;
  /** Pieces that could not be read, by title and reason. */
  skipped: string[];
}

/** A piece file ready to be stored: the id it is for (from its name) and its content. */
export interface PieceUpload {
  id: string;
  name: string;
  file: Blob;
}

/** What storing one piece file did. */
export interface ImportOutcome {
  id: string;
  result: "created" | "updated" | "failed";
  message?: string;
}

const MAX_ZIP_ENTRIES = 500;
const MAX_FILE_BYTES = 25 * 1024 * 1024; // the server's default upload limit

/**
 * Piece files: a piece as a JSON file (`<id>.piece.json`, the same document the server stores), and
 * the whole library as a zip of them. The file name carries the id, so that importing the files
 * again puts every piece back under the same id (see `idFromFileName`).
 */
export class PieceFiles {
  static readonly SUFFIX = ".piece.json";

  constructor(private readonly fetchPiece: (id: string) => Promise<Piece> = api.getPiece) {}

  static fileName(pieceId: string): string {
    return `${pieceId}${PieceFiles.SUFFIX}`;
  }

  /** The piece id a file is for: its name without folders and without `.piece.json` (or `.json`). */
  static idFromFileName(name: string): string {
    const base = name.split(/[\\/]/).pop() ?? name;
    return base.replace(/\.piece\.json$/i, "").replace(/\.json$/i, "");
  }

  async exportPiece(pieceId: string): Promise<ExportedFile> {
    return this.file(pieceId, await this.fetchPiece(pieceId));
  }

  /** Every piece that can be read, in one zip. */
  async exportLibrary(pieces: readonly PieceSummary[], onProgress?: (done: number, total: number) => void): Promise<LibraryExport> {
    const entries: Record<string, Uint8Array> = {};
    const skipped: string[] = [];
    for (const [i, summary] of pieces.entries()) {
      onProgress?.(i, pieces.length);
      if (summary.error != null) {
        skipped.push(`${summary.title}: ${summary.error}`);
        continue;
      }
      const file = this.file(summary.id, await this.fetchPiece(summary.id));
      entries[file.name] = file.bytes;
    }
    onProgress?.(pieces.length, pieces.length);
    const stamp = new Date().toISOString().slice(0, 10);
    const zip = zipSync(entries, { level: 6 });
    return { file: { name: `tonetool-library-${stamp}.zip`, bytes: zip, mime: MIME.zip }, skipped };
  }

  /**
   * The piece files in what the user chose: `.json` files as they are, `.zip` files opened (the
   * library export is one). Anything else, and any second file for the same id, is left out and
   * named in `problems`. The server decides whether a file really is a piece.
   */
  static async readUploads(files: readonly File[], t: Translate = english): Promise<{ uploads: PieceUpload[]; problems: string[] }> {
    const uploads: PieceUpload[] = [];
    const problems: string[] = [];
    const add = (name: string, file: Blob) => {
      const id = PieceFiles.idFromFileName(name);
      if (uploads.some((u) => u.id === id)) problems.push(t("problem.duplicate", { name, id }));
      else uploads.push({ id, name, file });
    };
    for (const file of files) {
      if (/\.zip$/i.test(file.name)) {
        try {
          const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
            filter: ({ name, originalSize }) =>
              /\.json$/i.test(name) && !name.startsWith("__MACOSX/") && !name.endsWith("/") && originalSize <= MAX_FILE_BYTES,
          });
          const names = Object.keys(entries);
          if (names.length === 0) problems.push(t("problem.emptyZip", { name: file.name }));
          if (names.length > MAX_ZIP_ENTRIES) problems.push(t("problem.tooManyFiles", { name: file.name, count: MAX_ZIP_ENTRIES }));
          else for (const name of names) add(name, new Blob([entries[name]! as BlobPart], { type: "application/json" }));
        } catch {
          problems.push(t("problem.badZip", { name: file.name }));
        }
      } else if (/\.json$/i.test(file.name)) {
        add(file.name, file);
      } else {
        problems.push(t("problem.badFile", { name: file.name }));
      }
    }
    return { uploads, problems };
  }

  /** A piece as the text of its file: what the export writes and the JSON editor shows. */
  static text(piece: Piece): string {
    return `${JSON.stringify(piece, null, 2)}\n`;
  }

  private file(pieceId: string, piece: Piece): ExportedFile {
    const bytes = new TextEncoder().encode(PieceFiles.text(piece));
    return { name: PieceFiles.fileName(pieceId), bytes, mime: "application/json" };
  }
}
