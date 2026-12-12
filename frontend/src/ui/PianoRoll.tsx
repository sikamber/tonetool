import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { usePitchTrace, usePlaybackPosition, usePlayerState } from "../audio/hooks";
import { useT } from "../i18n/I18nProvider";
import { keyLabel } from "../music/key";
import { PianoRollLayout } from "../music/pianoRoll";
import { useFocusVoice } from "./focusVoice";
import type { PanelProps } from "./panels";
import { DEFAULT_ROLL_OPTIONS, footerHeight, headerHeight, LABEL_WIDTH, lyricMeasure, PianoRollPainter, type RollOptions } from "./pianoRollPainter";
import { useSettings } from "./settings";
import { PanelHeader } from "./PanelHeader";
import { CheckSetting } from "./SettingsMenu";

/** `zoom` is pixels per second, `rowHeight` pixels per semitone (the vertical zoom). */
const DEFAULT_SETTINGS = { show: true, zoom: 60, rowHeight: 10, follow: true, latencyMs: 0, ...DEFAULT_ROLL_OPTIONS };

/**
 * The roll takes the height that is left in the window below where it starts (the sections and the lyrics
 * are above it), less the legend under it and the playback bar over the bottom of the window, so that
 * zooming in scrolls inside the roll instead of making the page longer. Never less than this, so on a
 * small window the roll is still usable and the page scrolls.
 */
const SPACE_BELOW = 145;
const MIN_HEIGHT = 240;
/** Keep the playhead in the left part of the view: scroll when it passes this fraction. */
const FOLLOW_EDGE = 0.85;

/**
 * The height the element may have so that it ends within the window: what is left of the window's height
 * below the element's place on the page (which does not depend on how far the page is scrolled), less
 * `SPACE_BELOW`. Kept up to date when the window is resized and when anything above moves the element.
 */
function useAvailableHeight(ref: RefObject<HTMLElement | null>): number {
  const [available, setAvailable] = useState(MIN_HEIGHT);
  useLayoutEffect(() => {
    const update = () => {
      const el = ref.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY; // where it starts on the page
      const height = Math.max(MIN_HEIGHT, Math.floor(window.innerHeight - top - SPACE_BELOW));
      setAvailable((previous) => (previous === height ? previous : height));
    };
    update();
    window.addEventListener("resize", update);
    // things above it change size (the sections wrap, another voice has a taller lyrics box)
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    return () => {
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, [ref]);
  return available;
}

/**
 * A piano roll of the piece in performed order: time to the right, pitch up, each note coloured by
 * its place in the key (red do ... pink ti). Click to jump there.
 *
 * Only the visible window is painted on a canvas of the size of the view, so a long piece never
 * needs a huge canvas. While playing, the canvas is repainted every frame for a smooth playhead.
 */
export function PianoRoll({ piece, player }: PanelProps) {
  const t = useT();
  const { focus } = useFocusVoice(piece);
  const state = usePlayerState(player);
  const timeline = player.getTimeline();
  const { seconds } = usePlaybackPosition(player);
  const [settings, change] = useSettings("tonetool.pianoRoll", DEFAULT_SETTINGS);
  const { show, zoom: pixelsPerSecond, rowHeight, follow } = settings;
  const { showOtherVoices, coloredNotes, showLyrics, showMelodyLyrics, showChords, lyricSize } = settings;
  const options = useMemo<RollOptions>(
    () => ({ showOtherVoices, coloredNotes, showLyrics, showMelodyLyrics, showChords, lyricSize }),
    [showOtherVoices, coloredNotes, showLyrics, showMelodyLyrics, showChords, lyricSize],
  );
  const header = headerHeight(options);

  // Not remembered between visits: the browser asks for the microphone only when it is turned on here.
  const [microphone, setMicrophone] = useState(false);
  const [microphoneError, setMicrophoneError] = useState<string | null>(null);
  const pitchTrace = usePitchTrace(player, microphone, settings.latencyMs / 1000, (message) => {
    setMicrophone(false);
    setMicrophoneError(message);
  });

  const layout = useMemo(
    () => new PianoRollLayout(timeline, { pixelsPerSecond, rowHeight, measureLyric: lyricMeasure(lyricSize) }),
    [timeline, pixelsPerSecond, rowHeight, lyricSize],
  );
  const painter = useMemo(() => new PianoRollPainter(layout), [layout]);
  const muted = useMemo(() => new Set(state.voices.filter((v) => v.muted).map((v) => v.trackId)), [state.voices]);

  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const available = useAvailableHeight(scroller);

  // Show where the voice in focus sings: scroll up or down so that the middle of its pitches is in the middle
  // of the roll, when the voice or the vertical zoom changes (not on every change of the layout, which would
  // undo the person's own scrolling).
  useLayoutEffect(() => {
    const el = scroller.current;
    const pitches = layout.pitchesOf(focus);
    if (!el || !pitches) return;
    const rowsHeight = el.clientHeight - header - footerHeight(layout, options);
    const middle = layout.yOfPitch(pitches.median) + layout.rowHeight / 2;
    el.scrollTop = Math.max(0, middle - rowsHeight / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, rowHeight, show]);

  /**
   * Where the playhead is drawn: while playing, the delay behind the position, so that it is where the music is
   * in what the person hears (a Bluetooth headset plays it late). The sung line is placed by the same delay, so
   * it starts at the playhead. At rest it is the position itself, so that a click lands where it is drawn.
   */
  const latency = settings.latencyMs / 1000;
  const shownPosition = useCallback(
    () => (player.getState().status === "playing" ? Math.max(0, player.position - latency) : player.position),
    [player, latency],
  );

  const paint = useCallback(() => {
    const el = scroller.current;
    const target = canvas.current;
    if (!el || !target) return;
    const width = el.clientWidth;
    const height = el.clientHeight;
    const scale = window.devicePixelRatio || 1;
    if (target.width !== Math.round(width * scale) || target.height !== Math.round(height * scale)) {
      target.width = Math.round(width * scale);
      target.height = Math.round(height * scale);
      target.style.width = `${width}px`;
      target.style.height = `${height}px`;
    }
    const ctx = target.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    painter.paint(ctx, {
      width,
      height,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
      playheadSec: shownPosition(),
      focusTrack: focus,
      mutedTracks: muted,
      options,
      pitchTrace: microphone ? pitchTrace : null,
    });
  }, [painter, shownPosition, player, muted, focus, options, show, pitchTrace, microphone]); // `show`: made again when the roll is shown again, to be painted on its new canvas

  /** Scroll sideways so the playhead is in view (when following). */
  const followPlayhead = useCallback(() => {
    const el = scroller.current;
    if (!el || !follow) return;
    const x = layout.timeToX(shownPosition());
    const view = el.clientWidth - LABEL_WIDTH;
    if (x < el.scrollLeft || x > el.scrollLeft + view * FOLLOW_EDGE) el.scrollLeft = Math.max(0, x - view * 0.15);
  }, [layout, shownPosition, follow]);

  // Repaint when anything that is drawn changes (also on seek, stop, mute: the player's state changes).
  useEffect(() => {
    followPlayhead();
    paint();
  }, [paint, followPlayhead, state]);

  // While playing, repaint every frame.
  useEffect(() => {
    if (state.status !== "playing") return;
    let frame = requestAnimationFrame(function loop() {
      followPlayhead();
      paint();
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, [state.status, paint, followPlayhead]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(paint);
    observer.observe(el);
    return () => observer.disconnect();
  }, [paint]);

  const seekTo = (clientX: number) => {
    const el = scroller.current;
    if (!el) return;
    const x = clientX - el.getBoundingClientRect().left;
    if (x >= LABEL_WIDTH) player.seek(layout.xToTime(x - LABEL_WIDTH + el.scrollLeft));
  };

  // the legend is of the key in force where the music is now
  const currentKey = timeline.spanAt(seconds).key;
  const colors = layout.colorsAt(layout.timeToX(seconds));
  const legend = useMemo(() => colors.legend(), [colors]);

  return (
    <section>
      <PanelHeader title={t("roll.title")} settingsLabel={t("roll.settings")} open={show}>
          <CheckSetting label={t("roll.show")} checked={show} onChange={(checked) => change({ show: checked })} />
          <label className="flex items-center justify-between gap-3">
            {t("roll.zoom")}
            <input
              type="range"
              aria-label={t("roll.zoomLabel")}
              min={20}
              max={200}
              step={10}
              value={pixelsPerSecond}
              onChange={(e) => change({ zoom: Number(e.target.value) })}
              className="w-28"
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            {t("roll.verticalZoom")}
            <input
              type="range"
              aria-label={t("roll.verticalZoomLabel")}
              min={6}
              max={24}
              step={1}
              value={rowHeight}
              onChange={(e) => change({ rowHeight: Number(e.target.value) })}
              className="w-28"
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            {t("roll.lyricSize")}
            <input
              type="range"
              aria-label={t("roll.lyricSizeLabel")}
              min={11}
              max={22}
              step={1}
              value={lyricSize}
              onChange={(e) => change({ lyricSize: Number(e.target.value) })}
              className="w-28"
            />
          </label>
          <CheckSetting label={t("roll.follow")} checked={follow} onChange={(checked) => change({ follow: checked })} />
          <CheckSetting label={t("roll.otherVoices")} checked={showOtherVoices} onChange={(checked) => change({ showOtherVoices: checked })} />
          <CheckSetting label={t("roll.colored")} checked={coloredNotes} onChange={(checked) => change({ coloredNotes: checked })} />
          <CheckSetting label={t("roll.lyrics")} checked={showLyrics} onChange={(checked) => change({ showLyrics: checked })} />
          <CheckSetting label={t("roll.melodyLyrics")} checked={showMelodyLyrics} onChange={(checked) => change({ showMelodyLyrics: checked })} />
          <CheckSetting label={t("roll.chords")} checked={showChords} onChange={(checked) => change({ showChords: checked })} />
          <CheckSetting
            label={t("roll.microphone")}
            checked={microphone}
            onChange={(checked) => {
              setMicrophoneError(null);
              setMicrophone(checked);
            }}
          />
          <label className="flex items-center justify-between gap-3">
            {t("roll.delay", { ms: settings.latencyMs })}
            <input
              type="range"
              aria-label={t("roll.delayLabel")}
              min={0}
              max={500}
              step={10}
              value={settings.latencyMs}
              onChange={(e) => change({ latencyMs: Number(e.target.value) })}
              className="w-24"
            />
          </label>
          <p className="text-xs text-zinc-500">{t("roll.microphoneHelp")}</p>
      </PanelHeader>
      {microphoneError && (
        <p role="alert" className="mb-2 text-xs text-red-400">
          {microphoneError}
        </p>
      )}

      {show && (
        <>
      <div
        ref={scroller}
        onScroll={paint}
        className="overflow-auto rounded-lg border border-zinc-800 bg-zinc-950"
        style={{ height: Math.min(header + layout.height + footerHeight(layout, options), available) }}
      >
        <div style={{ width: LABEL_WIDTH + layout.width, minWidth: "100%", height: header + layout.height + footerHeight(layout, options) }}>
          <canvas
            ref={canvas}
            role="img"
            aria-label={t("roll.canvas")}
            onClick={(e) => seekTo(e.clientX)}
            style={{ position: "sticky", top: 0, left: 0, display: "block", cursor: "pointer" }}
          />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px] text-zinc-400">
        {!coloredNotes ? null : colors.hasKey ? (
          <>
            {legend.map((color) => (
              <span
                key={color.syllable}
                className="rounded px-1.5 py-0.5 font-medium text-zinc-950"
                style={{ backgroundColor: color.css }}
              >
                {color.syllable}
              </span>
            ))}
            <span className="ml-2 text-zinc-500">
              {t("roll.legend", { key: keyLabel(currentKey, t) })}
            </span>
          </>
        ) : (
          <span className="text-zinc-500">{t("roll.noKey")}</span>
        )}
      </div>
        </>
      )}
    </section>
  );
}
