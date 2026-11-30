import { useState } from "react";
import type { Piece } from "../api/types";
import { usePlaybackPosition, usePlayerState } from "../audio/hooks";
import type { Player } from "../audio/player";
import { ExportPanel } from "./ExportPanel";
import { DownloadIcon, MixerIcon, PauseIcon, PlayIcon, StopIcon } from "./icons";
import { Popup } from "./Popup";
import { useSpaceToPlay } from "./spaceToPlay";
import { VoiceMixer } from "./VoiceMixer";

const format = (seconds: number): string => {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

const iconButton =
  "grid h-10 w-10 shrink-0 place-items-center rounded-md border border-zinc-700 hover:bg-zinc-800 disabled:opacity-40 aria-expanded:bg-zinc-800";

/**
 * The playback bar, fixed to the bottom of the screen: play, pause and stop, the position, the tempo and
 * the metronome, and buttons that open the voice mixer and the downloads in popups over it. One popup
 * is open at a time. The buttons are icons; their names are in `aria-label` and `title`.
 */
export function TransportBar({ piece, player }: { piece: Piece; player: Player }) {
  const { status, tempoScale, metronome } = usePlayerState(player);
  const { seconds } = usePlaybackPosition(player);
  const playing = status === "playing";
  const [popup, setPopup] = useState<"voices" | "download" | null>(null);
  useSpaceToPlay(player, playing);
  const toggle = (name: "voices" | "download") => (open: boolean) => setPopup(open ? name : popup === name ? null : popup);

  return (
    <section aria-label="Playback" className="fixed inset-x-0 bottom-0 z-20 border-t border-zinc-800 bg-zinc-900/95 backdrop-blur">
      <div className="mx-auto max-w-4xl px-4">
        <div className="relative flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
          <button
            type="button"
            onClick={() => (playing ? player.pause() : void player.play())}
            aria-label={playing ? "Pause" : "Play"}
            title={`${playing ? "Pause" : "Play"} (space bar)`}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-amber-400 text-zinc-950 hover:bg-amber-300"
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button
            type="button"
            onClick={() => player.stop()}
            disabled={status === "stopped"}
            aria-label="Stop"
            title="Stop"
            className={iconButton}
          >
            <StopIcon />
          </button>
          <input
            type="range"
            aria-label="Position"
            min={0}
            max={player.duration}
            step={0.1}
            value={seconds}
            onChange={(e) => player.seek(Number(e.target.value))}
            className="min-w-24 flex-1"
          />
          <span className="w-[5.5rem] text-right font-mono text-xs tabular-nums text-zinc-300">
            {format(seconds)} / {format(player.duration)}
          </span>
          <label className="flex items-center gap-2 text-sm text-zinc-400">
            Tempo
            <input
              type="range"
              aria-label="Tempo"
              min={0.5}
              max={1.2}
              step={0.05}
              value={tempoScale}
              onChange={(e) => player.setTempoScale(Number(e.target.value))}
              className="w-24"
            />
            <span className="w-10 font-mono tabular-nums text-zinc-300">{Math.round(tempoScale * 100)}%</span>
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-400">
            <input type="checkbox" checked={metronome} onChange={(e) => player.setMetronome(e.target.checked)} />
            Metronome
          </label>
          <Popup
            label="Voices"
            button={<MixerIcon />}
            buttonClass={iconButton}
            placement="above"
            anchor="ancestor"
            open={popup === "voices"}
            onOpenChange={toggle("voices")}
            panelClass="max-h-[70vh] w-full overflow-y-auto"
          >
            <VoiceMixer piece={piece} player={player} />
          </Popup>
          <Popup
            label="Download"
            button={<DownloadIcon />}
            buttonClass={iconButton}
            placement="above"
            anchor="ancestor"
            open={popup === "download"}
            onOpenChange={toggle("download")}
            panelClass="max-h-[70vh] w-full max-w-xl overflow-y-auto p-4"
          >
            <ExportPanel piece={piece} player={player} />
          </Popup>
        </div>
      </div>
    </section>
  );
}
