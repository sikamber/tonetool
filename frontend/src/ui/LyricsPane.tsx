import { useEffect, useMemo, useRef } from "react";
import { usePlaybackPosition, usePlayerState } from "../audio/hooks";
import { useT } from "../i18n/I18nProvider";
import { LyricsView, type LyricLine, type LyricSyllable, type LyricWord } from "../music/lyrics";
import { useFocusVoice } from "./focusVoice";
import type { PanelProps } from "./panels";
import { useSettings } from "./settings";
import { PanelHeader } from "./PanelHeader";
import { CheckSetting } from "./SettingsMenu";

const DEFAULT_SETTINGS: { show: boolean; showMelodyLyrics: boolean } = { show: true, showMelodyLyrics: true };

/**
 * The lyrics of the voice in focus (or of the first voice that has any, if it has none). Where the
 * melody voice sings other words than this voice, a small faint line with those words stands over its
 * own, so a voice on "du" sees what the words are.
 */
export function LyricsPane({ piece, player }: PanelProps) {
  const t = useT();
  const { focus } = useFocusVoice(piece);
  const [settings, change] = useSettings("tonetool.lyrics", DEFAULT_SETTINGS);
  const { status } = usePlayerState(player);
  const { seconds } = usePlaybackPosition(player);

  // The player builds a new timeline when the tempo or the piece's sections change (and tells us by
  // changing its state), so the views follow the timeline object itself.
  const timeline = player.getTimeline();
  const views = useMemo(
    () => piece.tracks.map((t) => new LyricsView(timeline, t.id)).filter((v) => !v.isEmpty),
    [piece.tracks, timeline],
  );
  const view = views.find((v) => v.trackId === focus) ?? views[0];
  const box = useRef<HTMLDivElement>(null);

  const index = view ? view.sectionIndexAt(seconds) : 0;
  const shown = view?.sections[index];
  const sung = view && status !== "stopped" ? view.syllableAt(seconds) : null;
  // a line in which this voice rests and only the melody's words would show is left out without them
  const visibleLines = (lines: readonly LyricLine[]) => lines.filter((l) => settings.showMelodyLyrics || l.words.length > 0);
  const lineIndex = sung && shown ? visibleLines(shown.lines).findIndex((l) => l.words.some((w) => w.syllables.includes(sung))) : -1;

  // Keep the sung line in view in a long section, scrolling the box itself and not the page.
  useEffect(() => {
    const el = box.current;
    const current = el?.querySelector<HTMLElement>('[data-current="true"]');
    const line = current?.children[lineIndex + 1] as HTMLElement | undefined; // child 0 is the section name
    if (el && line) el.scrollTop = line.offsetTop - el.clientHeight / 3;
  }, [lineIndex, shown?.section.id]);

  if (!view || !shown) return null;
  const labels = new Map(piece.tracks.map((t) => [t.id, t.label]));

  return (
    <section>
      <PanelHeader title={t("lyrics.title")} settingsLabel={t("lyrics.settings")} open={settings.show}>
        <CheckSetting label={t("lyrics.showBox")} checked={settings.show} onChange={(checked) => change({ show: checked })} />
        <CheckSetting
          label={t("lyrics.showMelody")}
          checked={settings.showMelodyLyrics}
          onChange={(checked) => change({ showMelodyLyrics: checked })}
        />
      </PanelHeader>
      {/*
        Every section of the voice is laid in the same place and only the current one is seen, so the box is as
        tall as the tallest section (up to its limit) however the lines wrap, and does not change size when the
        music moves on to another section and push what is under it around.
      */}
      {settings.show && (
      <div ref={box} className="relative max-h-[min(18rem,30vh)] overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-900 p-4">
        <div className="grid">
          {view.sections.map((entry, i) => {
            const current = i === index;
            return (
              <div
                key={entry.section.id}
                data-current={current}
                aria-hidden={!current}
                className={`space-y-3 [grid-area:1/1] ${current ? "" : "invisible"}`}
              >
                <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{entry.section.name}</div>
                {visibleLines(entry.lines).map((line, k) => (
                  <div key={k}>
                    {settings.showMelodyLyrics && (line.melody.length > 0 || line.melodySilent) && (
                      <MelodyLine words={line.melody} voice={labels.get(line.melodyTrackId ?? "")} onSeek={(t) => player.seek(t)} />
                    )}
                    {line.words.length > 0 ? (
                      <Line words={line.words} current={current ? sung : null} onSeek={(t) => player.seek(t)} />
                    ) : (
                      // this voice rests through the line while the melody sings: an ellipsis, so the two rows still line up
                      <p className="text-lg leading-relaxed text-zinc-600 sm:text-xl" aria-label={t("lyrics.rests")}>
                        …
                      </p>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      )}
    </section>
  );
}

/**
 * What the melody voice sings where this voice sings something else (a "du", say): the words that go
 * with these notes, small and faint over the voice's own line. Click a word to go there.
 */
function MelodyLine({ words, voice, onSeek }: { words: LyricWord[]; voice: string | undefined; onSeek: (seconds: number) => void }) {
  const t = useT();
  return (
    <p className="text-sm leading-snug text-zinc-500" title={voice ? t("lyrics.wordsBy", { voice }) : t("lyrics.words")}>
      {voice && <span className="mr-2 text-[10px] uppercase tracking-wide text-zinc-600">{voice}</span>}
      {words.length === 0 && <span aria-label={t("lyrics.rests")}>…</span>}
      {words.map((word, w) => (
        <button
          key={w}
          type="button"
          onClick={() => onSeek(word.syllables[0]!.startSec)}
          title={t("lyrics.goHere")}
          className="mr-[0.4em] whitespace-nowrap rounded-sm hover:text-zinc-300"
        >
          {word.syllables.map((syllable) => syllable.text).join("")}
        </button>
      ))}
    </p>
  );
}

function Line({
  words,
  current,
  onSeek,
}: {
  words: LyricWord[];
  current: LyricSyllable | null;
  onSeek: (seconds: number) => void;
}) {
  const t = useT();
  return (
    <p className="text-lg leading-relaxed text-balance sm:text-xl">
      {words.map((word, w) => (
        <span key={w} className="mr-[0.4em] inline-block whitespace-nowrap">
          {word.syllables.map((syllable) => {
            const isCurrent = syllable === current;
            const done = current != null && syllable.startSec < current.startSec;
            return (
              <button
                key={syllable.startSec}
                type="button"
                onClick={() => onSeek(syllable.startSec)}
                title={t("lyrics.goHere")}
                className={`rounded-sm px-px ${
                  isCurrent ? "bg-amber-400 text-zinc-950" : done ? "text-zinc-500 hover:text-zinc-300" : "text-zinc-100 hover:bg-zinc-800"
                }`}
              >
                {syllable.text}
              </button>
            );
          })}
        </span>
      ))}
    </p>
  );
}
