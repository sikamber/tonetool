import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import { useSavePiece } from "../api/hooks";
import { formatRanges, parseRanges, PieceDraft, sameSegments, VOICE_KINDS } from "../music/pieceDraft";
import { describeSection } from "../music/sections";
import type { Section, VoiceKind } from "../api/types";
import { ANY_LYRIC_LINE } from "../music/lyricLine";
import { buttonClass } from "./FilePicker";
import { KeyField } from "./KeyField";
import { SwingField } from "./SwingField";
import { MelodyField } from "./MelodyField";
import { TempoField } from "./TempoField";

const input = "rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm";

interface Props {
  pieceId: string;
  draft: PieceDraft;
  onChange: (draft: PieceDraft) => void;
}

/** Edit a piece's title, voices, sections and bars (tempo, key, swing, melody voice, lyric lines). Changes show in the player at once; Save stores them. */
export function EditPanel({ pieceId, draft, onChange }: Props) {
  const save = useSavePiece(pieceId);
  const errors = save.error instanceof ApiError ? save.error.messages : save.error ? [save.error.message] : [];
  const { piece } = draft;

  return (
    <section className="space-y-6 rounded-lg border border-amber-400/40 bg-zinc-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium uppercase tracking-wide text-zinc-400">Edit piece</h3>
        <div className="flex items-center gap-3">
          {draft.dirty && <span className="text-xs text-amber-300">Unsaved changes</span>}
          <button type="button" className={buttonClass} disabled={!draft.dirty || save.isPending} onClick={() => { save.reset(); onChange(draft.revert()); }}>
            Revert
          </button>
          <button
            type="button"
            disabled={!draft.dirty || save.isPending}
            onClick={() => save.mutate(draft.toEdits())}
            className="rounded-md bg-amber-400 px-4 py-2 text-sm font-medium text-zinc-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {save.isPending ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 rounded-md border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-300">
          {errors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}

      <label className="block text-sm text-zinc-400">
        Title
        <input
          value={piece.title}
          onChange={(e) => onChange(draft.setTitle(e.target.value))}
          className={`${input} mt-1 block w-full`}
        />
      </label>

      <div>
        <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">Voices</h4>
        <ul className="space-y-2">
          {piece.tracks.map((track) => (
            <li key={track.id} className="flex flex-wrap items-center gap-3">
              <span className="w-8 font-mono text-xs text-zinc-500">{track.id}</span>
              <input
                aria-label={`${track.id} label`}
                value={track.label}
                onChange={(e) => onChange(draft.setTrack(track.id, { label: e.target.value }))}
                className={`${input} w-40`}
              />
              <select
                aria-label={`${track.id} voice kind`}
                value={track.voice ?? "other"}
                onChange={(e) => onChange(draft.setTrack(track.id, { voice: e.target.value as VoiceKind }))}
                className={input}
              >
                {VOICE_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">
          Sections <span className="normal-case text-zinc-600">(played in this order; bars count from 1)</span>
        </h4>
        <ul className="space-y-3">
          {piece.sections.map((section, index) => (
            <SectionRow key={section.id} draft={draft} section={section} index={index} onChange={onChange} />
          ))}
        </ul>
        <button type="button" className={`${buttonClass} mt-3`} onClick={() => onChange(draft.addSection())}>
          Add section
        </button>
      </div>

      <BarList draft={draft} onChange={onChange} />
    </section>
  );
}

function SectionRow({
  draft,
  section,
  index,
  onChange,
}: {
  draft: PieceDraft;
  section: Section;
  index: number;
  onChange: (draft: PieceDraft) => void;
}) {
  const { piece } = draft;
  const measureCount = piece.measures.length;
  const [text, setText] = useState(() => formatRanges(section.segments));
  const parsed = parseRanges(text, measureCount);

  // Follow changes that did not come from typing here (revert, a reloaded piece).
  useEffect(() => {
    const current = parseRanges(text, measureCount);
    if (!(current.ok && sameSegments(current.segments, section.segments))) setText(formatRanges(section.segments));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section.segments]);

  const lines = draft.availableLyricNumbers(section.id);
  const lyric = section.lyric_number ?? "";
  const printed = describeSection(piece, section);
  const first = section.segments[0]?.start ?? 0;
  const printedFirst = piece.measures[first]?.number ?? first + 1;
  const typed = formatRanges(section.segments);
  const last = piece.sections.length - 1;

  return (
    <li className="grid gap-x-3 gap-y-2 rounded-md border border-zinc-800 p-3 sm:grid-cols-[1fr_1fr_auto]">
      <label className="text-xs text-zinc-500">
        Name
        <input
          value={section.name}
          onChange={(e) => onChange(draft.renameSection(section.id, e.target.value))}
          className={`${input} mt-1 block w-full text-zinc-100`}
        />
      </label>
      <label className="text-xs text-zinc-500">
        Bars
        <input
          value={text}
          aria-invalid={!parsed.ok}
          onChange={(e) => {
            setText(e.target.value);
            const result = parseRanges(e.target.value, measureCount);
            if (result.ok) onChange(draft.setSegments(section.id, result.segments));
          }}
          className={`${input} mt-1 block w-full text-zinc-100 ${parsed.ok ? "" : "border-red-400"}`}
        />
        {!parsed.ok && <span className="text-red-400">{parsed.error}</span>}
        {parsed.ok && printed !== typed && <span className="text-zinc-500">printed as {printed}</span>}
      </label>
      <div className="flex items-end gap-2">
        <button type="button" aria-label="Move up" disabled={index === 0} className={buttonClass} onClick={() => onChange(draft.moveSection(section.id, -1))}>
          ↑
        </button>
        <button type="button" aria-label="Move down" disabled={index === last} className={buttonClass} onClick={() => onChange(draft.moveSection(section.id, 1))}>
          ↓
        </button>
        <button type="button" aria-label="Remove section" disabled={last === 0} className={buttonClass} onClick={() => onChange(draft.removeSection(section.id))}>
          Remove
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500 sm:col-span-3">
        <label className="flex items-center gap-2">
          Lyric line
          <select
            value={lyric}
            onChange={(e) => onChange(draft.setLyricNumber(section.id, e.target.value || null))}
            className={`${input} text-zinc-100`}
          >
            <option value="">none</option>
            {lines.map((line) => (
              <option key={line} value={line}>
                line {line}
              </option>
            ))}
            <option value={ANY_LYRIC_LINE} title="For voices whose lyrics are on different lines from note to note">
              any (the first lyric of each note)
            </option>
            {lyric && lyric !== ANY_LYRIC_LINE && !lines.includes(lyric) && <option value={lyric}>line {lyric} (not in these bars)</option>}
          </select>
        </label>
        <label className="flex items-center gap-2" title="The tempo mark of the section's first bar; the tempo goes on until the next mark">
          Tempo at bar {printedFirst}
          <TempoField
            label={`${section.name} tempo`}
            value={draft.tempos[first] ?? 0}
            marked={piece.measures[first]?.tempo != null}
            required={first === 0}
            onChange={(tempo) => onChange(draft.setMeasure(first, { tempo }))}
          />
          <span>BPM</span>
        </label>
        <label className="flex items-center gap-2" title="The key mark of the section's first bar; the key goes on until the next mark">
          Key at bar {printedFirst}
          <KeyField
            label={`${section.name} key`}
            value={draft.keys[first] ?? null}
            before={draft.keyBefore(first)}
            marked={piece.measures[first]?.key != null}
            onChange={(key) => onChange(draft.setMeasure(first, { key }))}
          />
        </label>
        <label className="flex items-center gap-2" title="The swing mark of the section's first bar; the swing goes on until the next mark">
          Swing at bar {printedFirst}
          <SwingField
            label={`${section.name} swing`}
            value={draft.swings[first]!}
            before={draft.swingBefore(first)}
            marked={piece.measures[first]?.swing != null}
            onChange={(swing) => onChange(draft.setMeasure(first, { swing }))}
          />
        </label>
        <span
          className={`rounded-full border px-2 py-0.5 ${section.source === "user" ? "border-amber-400/50 text-amber-300" : "border-zinc-700"}`}
          title={section.source === "user" ? "Set by a person" : "Suggested from the score"}
        >
          {section.source ?? "auto"}
        </span>
      </div>
    </li>
  );
}

/**
 * Every bar of the score, one to a row, with its tempo, key and melody voice and whether a lyric line
 * starts there. A tempo, key or melody mark sits on one bar and goes on until the next, so a bar either
 * has a mark (bright) or shows the one it inherits (dim). These are the values the piece stores, and
 * what the player uses; the tempo slider in the player only scales the tempo. The melody list shows what
 * each voice sings in the bar, which also tells you who has the words.
 */
function BarList({ draft, onChange }: { draft: PieceDraft; onChange: (draft: PieceDraft) => void }) {
  const { piece } = draft;
  const tempos = draft.tempos;
  const marks = piece.measures.filter((m) => m.tempo != null).length;
  const keyMarks = piece.measures.filter((m) => m.key != null).length;
  const swingMarks = piece.measures.filter((m) => m.swing != null).length;
  const melodyMarks = piece.measures.filter((m) => m.melody != null).length;
  const lines = piece.measures.filter((m) => m.line_start).length;
  return (
    <details>
      <summary className="cursor-pointer text-xs font-medium uppercase tracking-wide text-zinc-500">
        Bars{" "}
        <span className="normal-case text-zinc-600">
          ({marks} tempo {marks === 1 ? "mark" : "marks"}, {keyMarks} key {keyMarks === 1 ? "mark" : "marks"}, {swingMarks} swing {swingMarks === 1 ? "mark" : "marks"}, {melodyMarks} melody{" "}
          {melodyMarks === 1 ? "mark" : "marks"}, {lines} lyric {lines === 1 ? "line" : "lines"})
        </span>
      </summary>
      <ul className="mt-3 flex flex-col gap-1">
        {piece.measures.map((measure, i) => (
          <li key={measure.index} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
            <span className="w-14 text-right font-mono">bar {measure.number}</span>
            <TempoField
              label={`Tempo of bar ${measure.number}`}
              value={tempos[i] ?? 0}
              marked={measure.tempo != null}
              required={i === 0}
              onChange={(tempo) => onChange(draft.setMeasure(i, { tempo }))}
            />
            <span>BPM</span>
            <KeyField
              label={`Key at bar ${measure.number}`}
              value={draft.keys[i] ?? null}
              before={draft.keyBefore(i)}
              marked={measure.key != null}
              onChange={(key) => onChange(draft.setMeasure(i, { key }))}
            />
            <SwingField
              label={`Swing at bar ${measure.number}`}
              value={draft.swings[i]!}
              before={draft.swingBefore(i)}
              marked={measure.swing != null}
              onChange={(swing) => onChange(draft.setMeasure(i, { swing }))}
            />
            <MelodyField
              draft={draft}
              index={i}
              label={`Melody voice at bar ${measure.number}`}
              onChange={(melody) => onChange(draft.setMeasure(i, { melody }))}
            />
            <label className="ml-auto flex items-center gap-1" title="A new line of lyrics starts at this bar">
              <input
                type="checkbox"
                aria-label={`Lyric line starts at bar ${measure.number}`}
                checked={measure.line_start}
                onChange={(e) => onChange(draft.setMeasure(i, { line_start: e.target.checked }))}
              />
              line
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}
