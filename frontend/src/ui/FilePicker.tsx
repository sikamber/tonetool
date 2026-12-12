import { useRef, type ReactNode } from "react";

export const SCORE_FILES = ".musicxml,.xml,.mxl";
export const AUDIO_FILES = ".mp3,.m4a,.ogg,.opus,.flac,.wav";
export const PIECE_FILES = ".json,.zip";

/** A button that opens the file dialog (for scores unless `accept` says otherwise) and hands over the chosen files. */
export function FilePicker({
  onFiles,
  accept = SCORE_FILES,
  multiple = false,
  disabled,
  className,
  children,
}: {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = ""; // so choosing the same file again still fires
          if (files.length > 0) onFiles(files);
        }}
      />
      <button type="button" disabled={disabled} className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
    </>
  );
}

export const buttonClass =
  "rounded-md border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50";
