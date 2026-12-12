import { useLogout, useSession } from "../api/hooks";
import type { Piece } from "../api/types";
import { usePlaybackPosition, usePlayerState } from "../audio/hooks";
import { LanguageSelect } from "../i18n/LanguageSelect";
import { useT } from "../i18n/I18nProvider";
import type { Player } from "../audio/player";
import { ExportPanel } from "./ExportPanel";
import { GearIcon, PauseIcon, PlayIcon, StopIcon } from "./icons";
import { Popup } from "./Popup";
import { useSpaceToPlay } from "./spaceToPlay";
import { VoiceMixer } from "./VoiceMixer";

const format = (seconds: number): string => {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

const iconButton =
  "grid h-9 w-9 shrink-0 place-items-center rounded-md border border-zinc-700 hover:bg-zinc-800 disabled:opacity-40 aria-expanded:bg-zinc-800 sm:h-10 sm:w-10";

/**
 * The playback bar, fixed to the bottom of the screen, in one row that fits any width: play, pause and
 * stop, the position (the part that gives way when the window is narrow), the time, and one settings button
 * that opens a popup over it with everything else: the tempo, the metronome, the mixer (total volume, the
 * mix shortcuts, each voice) and the downloads. The buttons are icons; their names are in `aria-label` and `title`.
 */
export function TransportBar({ piece, player }: { piece: Piece; player: Player }) {
  const t = useT();
  const { status, tempoScale, metronome } = usePlayerState(player);
  const { seconds } = usePlaybackPosition(player);
  const playing = status === "playing";
  useSpaceToPlay(player, playing);
  const session = useSession();
  const logout = useLogout();

  return (
    <section aria-label={t("transport.region")} className="fixed inset-x-0 bottom-0 z-20 border-t border-zinc-800 bg-zinc-900/95 backdrop-blur">
      <div className="mx-auto max-w-4xl px-3 sm:px-4">
        <div className="relative flex items-center gap-2 py-2 sm:gap-3 sm:py-3">
          <button
            type="button"
            onClick={() => (playing ? player.pause() : void player.play())}
            aria-label={playing ? t("transport.pause") : t("transport.play")}
            title={playing ? t("transport.pauseTitle") : t("transport.playTitle")}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-amber-400 text-zinc-950 hover:bg-amber-300 sm:h-10 sm:w-10"
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button
            type="button"
            onClick={() => player.stop()}
            disabled={status === "stopped"}
            aria-label={t("transport.stop")}
            title={t("transport.stop")}
            className={iconButton}
          >
            <StopIcon />
          </button>
          <input
            type="range"
            aria-label={t("transport.position")}
            min={0}
            max={player.duration}
            step={0.1}
            value={seconds}
            onChange={(e) => player.seek(Number(e.target.value))}
            className="min-w-0 flex-1"
          />
          <span className="shrink-0 whitespace-nowrap text-right font-mono text-xs tabular-nums text-zinc-300">
            {format(seconds)}
            <span className="hidden min-[400px]:inline"> / {format(player.duration)}</span>
          </span>
          <Popup
            label={t("transport.settings")}
            button={<GearIcon />}
            buttonClass={iconButton}
            placement="above"
            anchor="ancestor"
            panelClass="max-h-[70vh] w-full overflow-y-auto"
          >
            <div className="divide-y divide-zinc-800">
              <div className="space-y-4 p-4">
                <label className="flex items-center gap-3 text-sm text-zinc-300">
                  {t("transport.tempo")}
                  <input
                    type="range"
                    aria-label={t("transport.tempo")}
                    min={0.5}
                    max={1.2}
                    step={0.05}
                    value={tempoScale}
                    onChange={(e) => player.setTempoScale(Number(e.target.value))}
                    className="min-w-0 flex-1"
                  />
                  <span className="w-10 text-right font-mono tabular-nums text-zinc-300">{Math.round(tempoScale * 100)}%</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-zinc-300">
                  <input type="checkbox" checked={metronome} onChange={(e) => player.setMetronome(e.target.checked)} />
                  {t("transport.metronome")}
                </label>
              </div>
              <div>
                <VoiceMixer piece={piece} player={player} />
              </div>
              <div className="p-4">
                <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">{t("transport.download")}</h3>
                <ExportPanel piece={piece} player={player} />
              </div>
              <div className="p-4">
                <LanguageSelect className="justify-between" />
              </div>
              {session.data?.auth_required && session.data.authenticated && (
                <div className="flex items-center justify-between gap-3 p-4 text-sm text-zinc-400">
                  <span>{t("auth.signedInAs", { name: session.data.username ?? "" })}</span>
                  <button
                    type="button"
                    disabled={logout.isPending}
                    onClick={() => logout.mutate()}
                    className="rounded-md border border-zinc-700 px-3 py-1.5 hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {t("auth.logOut")}
                  </button>
                </div>
              )}
            </div>
          </Popup>
        </div>
      </div>
    </section>
  );
}
