import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ImportOutcome, PieceUpload } from "../export/pieceFiles";
import { api, ApiError } from "./client";
import type { AudioSettings, Piece, PieceEdits, SessionStatus } from "./types";

export const usePieces = () => useQuery({ queryKey: ["pieces"], queryFn: api.listPieces });

export const usePiece = (id: string | null) =>
  useQuery({ queryKey: ["pieces", id], queryFn: () => api.getPiece(id!), enabled: id !== null });

/** After something changed, the list is stale; a piece we were given back is already current. */
function useRefreshList() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["pieces"], exact: true });
}

export function useImportPiece() {
  const refresh = useRefreshList();
  return useMutation({ mutationFn: (file: File) => api.importPiece(file), onSuccess: refresh });
}

/** Stores piece files one by one; one that fails does not stop the others. */
export function useImportPieceFiles() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (uploads: readonly PieceUpload[]): Promise<ImportOutcome[]> => {
      const outcomes: ImportOutcome[] = [];
      for (const { id, file } of uploads) {
        try {
          const { created } = await api.importPieceFile(id, file);
          outcomes.push({ id, result: created ? "created" : "updated" });
        } catch (error) {
          outcomes.push({ id, result: "failed", message: error instanceof ApiError ? error.messages.join("; ") : String(error) });
        }
      }
      return outcomes;
    },
    // the list changed, and so may any piece that was open (replaced pieces are fetched again)
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["pieces"] }),
  });
}

export function useSavePiece(id: string) {
  const queryClient = useQueryClient();
  const refresh = useRefreshList();
  return useMutation({
    mutationFn: (edits: PieceEdits) => api.savePiece(id, edits),
    onSuccess: (piece: Piece) => {
      queryClient.setQueryData(["pieces", id], piece);
      return refresh();
    },
  });
}

export function useReplaceScore(id: string) {
  const queryClient = useQueryClient();
  const refresh = useRefreshList();
  return useMutation({
    mutationFn: (file: File) => api.replaceScore(id, file),
    onSuccess: (piece: Piece) => {
      queryClient.setQueryData(["pieces", id], piece);
      return refresh();
    },
  });
}

/** Changes to a piece's recording: each gives back the piece as it is then. */
export function useRecordingChanges(id: string) {
  const queryClient = useQueryClient();
  const onSuccess = (piece: Piece) => queryClient.setQueryData(["pieces", id], piece);
  return {
    upload: useMutation({ mutationFn: ({ file, gain }: { file: File; gain: number }) => api.uploadAudio(id, file, gain), onSuccess }),
    settings: useMutation({ mutationFn: (settings: AudioSettings) => api.saveAudioSettings(id, settings), onSuccess }),
    remove: useMutation({ mutationFn: () => api.removeAudio(id), onSuccess }),
  };
}

export function useDeletePiece(id: string) {
  const refresh = useRefreshList();
  return useMutation({ mutationFn: () => api.deletePiece(id), onSuccess: refresh });
}

export const useSession = () => useQuery({ queryKey: ["session"], queryFn: api.session });

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ username, password }: { username: string; password: string }) => api.login(username, password),
    onSuccess: (status: SessionStatus) => {
      queryClient.setQueryData(["session"], status);
      return queryClient.invalidateQueries({ queryKey: ["pieces"] });
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.logout(),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["pieces"] }); // what was loaded belongs to the user who left
      queryClient.setQueryData(["session"], { auth_required: true, authenticated: false, username: null } satisfies SessionStatus);
    },
  });
}
