import { useState } from "react";
import { useImportPieceFiles } from "../api/hooks";
import type { Piece } from "../api/types";
import { useT } from "../i18n/I18nProvider";
import { PieceFiles } from "../export/pieceFiles";
import { buttonClass } from "./FilePicker";

/**
 * The raw JSON of a piece in a text box, for small adjustments without a download and an upload.
 * Saving stores it the way importing a piece file does, so the server validates it exactly the same
 * way (and keeps the previous version as `piece.json.bak`); this only checks that it is JSON first.
 */
export function JsonEditor({ pieceId, piece, unsaved, onClose }: { pieceId: string; piece: Piece; unsaved: boolean; onClose: () => void }) {
  const t = useT();
  const original = PieceFiles.text(piece);
  const [text, setText] = useState(original);
  const save = useImportPieceFiles();

  let syntaxError: string | null = null;
  try {
    JSON.parse(text);
  } catch (e) {
    syntaxError = e instanceof Error ? e.message : String(e);
  }
  const changed = text !== original;
  const outcome = save.data?.[0];
  const serverError = outcome?.result === "failed" ? outcome.message : save.error?.message;

  const submit = () => {
    if (unsaved && !confirm(t("json.confirmSave", { warning: t("manage.unsaved") }))) return;
    const file = new Blob([text], { type: "application/json" });
    save.mutate([{ id: pieceId, name: PieceFiles.fileName(pieceId), file }], {
      onSuccess: ([result]) => {
        if (result?.result !== "failed") onClose();
      },
    });
  };

  return (
    <section className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
      <label className="block text-xs text-zinc-400" htmlFor="piece-json">
        {t("json.label")} — {t("json.help")}
      </label>
      <textarea
        id="piece-json"
        value={text}
        spellCheck={false}
        wrap="off"
        aria-invalid={syntaxError != null}
        onChange={(e) => {
          setText(e.target.value);
          save.reset();
        }}
        className="h-96 w-full resize-y rounded border border-zinc-700 bg-zinc-950 p-2 font-mono text-xs text-zinc-200 focus:border-amber-400 focus:outline-none"
      />
      {syntaxError && <p role="alert" className="text-sm text-red-400">{t("json.invalid", { message: syntaxError })}</p>}
      {serverError && <p role="alert" className="text-sm text-red-400">{serverError}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={buttonClass} disabled={syntaxError != null || !changed || save.isPending} onClick={submit}>
          {save.isPending ? t("json.saving") : t("json.save")}
        </button>
        <button type="button" className={buttonClass} onClick={onClose}>
          {t("json.cancel")}
        </button>
        {!changed && <span className="text-xs text-zinc-500">{t("json.unchanged")}</span>}
      </div>
    </section>
  );
}
