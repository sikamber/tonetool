import type { AudioSettings, Piece, PieceEdits, PieceFileResult, PieceSummary, SessionStatus } from "./types";

/** An error response from the server, with its message(s) flattened to readable strings. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly messages: string[],
  ) {
    super(messages.join("; "));
    this.name = "ApiError";
  }
}

/** Whether an error means "log in first". */
export const isUnauthorized = (error: unknown): boolean => error instanceof ApiError && error.status === 401;

/**
 * Readable messages from a FastAPI error body's `detail`: a string, or a list of `{loc, msg}` for
 * request-validation errors ("title: String should have at least 1 character").
 */
export function errorMessages(detail: unknown, fallback: string): string[] {
  if (typeof detail === "string" && detail) return [detail];
  if (Array.isArray(detail)) {
    const messages = detail.flatMap((item: unknown) => {
      if (typeof item === "string") return [item];
      if (item && typeof item === "object" && "msg" in item) {
        const { msg, loc } = item as { msg: unknown; loc?: unknown };
        const where = Array.isArray(loc) ? loc.filter((part) => part !== "body").join(".") : "";
        const text = String(msg).replace(/^Value error, /, "");
        return [where ? `${where}: ${text}` : text];
      }
      return [];
    });
    if (messages.length > 0) return messages;
  }
  return [fallback];
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const body: { detail?: unknown } | null = await response.json().catch(() => null);
    throw new ApiError(response.status, errorMessages(body?.detail, `${response.status} ${response.statusText}`));
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

const piecePath = (id: string) => `/api/pieces/${encodeURIComponent(id)}`;

/** Where a piece's recording is served; `file` (its name, new whenever the recording is replaced) keeps a browser from reusing an old one. */
export const audioUrl = (id: string, file: string): string => `${piecePath(id)}/audio?v=${encodeURIComponent(file)}`;

const withFile = (file: File): RequestInit => {
  const form = new FormData();
  form.append("file", file);
  return { method: "POST", body: form };
};

const postJson = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  session: () => request<SessionStatus>("/api/session"),
  login: (username: string, password: string) => request<SessionStatus>("/api/session", postJson({ username, password })),
  logout: () => request<void>("/api/session", { method: "DELETE" }),
  listPieces: () => request<PieceSummary[]>("/api/pieces"),
  getPiece: (id: string) => request<Piece>(piecePath(id)),
  importPiece: (file: File) => request<PieceSummary>("/api/pieces", withFile(file)),
  /** Stores a piece file under `id`: a new piece, or a replacement of the one with that id. */
  importPieceFile: (id: string, file: Blob) => {
    const form = new FormData();
    form.append("id", id);
    form.append("file", file, `${id}.piece.json`);
    return request<PieceFileResult>("/api/pieces/json", { method: "POST", body: form });
  },
  savePiece: (id: string, edits: PieceEdits) =>
    request<Piece>(piecePath(id), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(edits),
    }),
  replaceScore: (id: string, file: File) => request<Piece>(`${piecePath(id)}/score`, withFile(file)),
  /** `gain` is the recording's level at 100 % in the mixer (1 leaves it as recorded). */
  uploadAudio: (id: string, file: File, gain: number) => {
    const form = new FormData();
    form.append("file", file);
    form.append("gain", String(gain));
    return request<Piece>(`${piecePath(id)}/audio`, { method: "POST", body: form });
  },
  saveAudioSettings: (id: string, settings: AudioSettings) =>
    request<Piece>(`${piecePath(id)}/audio`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    }),
  removeAudio: (id: string) => request<Piece>(`${piecePath(id)}/audio`, { method: "DELETE" }),
  deletePiece: (id: string) => request<void>(piecePath(id), { method: "DELETE" }),
};
