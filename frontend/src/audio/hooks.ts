import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Piece } from "../api/types";
import { useT } from "../i18n/I18nProvider";
import { english, type Translate } from "../i18n/translate";
import { PitchTrace } from "../pitch/pitchTrace";
import { PitchListener } from "./pitchListener";
import { Player, type PlayerState } from "./player";

/**
 * One Player for the component's lifetime (created after mount, so React StrictMode's double mount
 * is safe), kept in step with `piece` as it is edited: only a change to the sections or the notes
 * rebuilds the timeline, so typing a title does not stop the music.
 */
export function usePlayer(piece: Piece, pieceId: string): Player | null {
  const [player, setPlayer] = useState<Player | null>(null);
  const first = useRef(piece);
  useEffect(() => {
    const created = new Player(first.current, pieceId);
    setPlayer(created);
    return () => created.dispose();
  }, [pieceId]);
  useEffect(() => {
    player?.updatePiece(piece);
  }, [player, piece]);
  return player;
}

export function usePlayerState(player: Player): PlayerState {
  return useSyncExternalStore(player.subscribe, player.getState);
}

export interface PlaybackPosition {
  seconds: number; // rounded to 0.1 s so the UI re-renders only when the display changes
  sectionId: string;
}

/** The playback position and current section, followed with requestAnimationFrame. */
export function usePlaybackPosition(player: Player): PlaybackPosition {
  const { status, tempoScale } = usePlayerState(player);
  const read = (): PlaybackPosition => {
    const seconds = player.position;
    return { seconds: Math.round(seconds * 10) / 10, sectionId: player.getTimeline().sectionAt(seconds).id };
  };
  const [position, setPosition] = useState(read);

  useEffect(() => {
    const update = () =>
      setPosition((previous) => {
        const next = read();
        return next.seconds === previous.seconds && next.sectionId === previous.sectionId ? previous : next;
      });
    update();
    if (status !== "playing") return;
    let frame = requestAnimationFrame(function loop() {
      update();
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, status, tempoScale]);

  return position;
}

/** What a person should be told when the microphone could not be started. */
export function describeMicrophoneError(error: unknown, t: Translate = english): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") return t("mic.blocked");
    if (error.name === "NotFoundError") return t("mic.notFound");
    if (error.name === "NotReadableError") return t("mic.notReadable");
  }
  return t("mic.failed", { message: error instanceof Error ? error.message : String(error) });
}

/**
 * What the person sings while the piece plays, as a trace over the piece's time. The microphone is opened
 * (and the browser asks for it) only once `enabled` is true, and closed when it is false again. Nothing is
 * recorded while the piece is not playing. `onError` is told if the microphone could not be started.
 *
 * `latencySec` is how late the person hears the music (a Bluetooth headset adds a lot): they sing in time
 * with what they hear, so what they sing is placed that much earlier in the piece. It can change while
 * listening, and applies to what is sung from then on.
 */
export function usePitchTrace(player: Player, enabled: boolean, latencySec: number, onError: (message: string) => void): PitchTrace {
  const trace = useMemo(() => new PitchTrace(), [player]); // eslint-disable-line react-hooks/exhaustive-deps
  const report = useRef(onError);
  report.current = onError;
  const translate = useT();
  const t = useRef(translate);
  t.current = translate;
  const latency = useRef(latencySec);
  latency.current = latencySec;

  useEffect(() => {
    trace.clear();
    if (!enabled) return;
    let cancelled = false;
    let listener: PitchListener | null = null;
    PitchListener.start((midi, age) => {
      if (midi === null || player.getState().status !== "playing") return;
      trace.add(player.position - age - latency.current, midi);
    }).then(
      (started) => {
        if (cancelled) void started.stop();
        else listener = started;
      },
      (error) => {
        if (!cancelled) report.current(describeMicrophoneError(error, t.current));
      },
    );
    return () => {
      cancelled = true;
      void listener?.stop();
    };
  }, [player, trace, enabled]);

  return trace;
}
