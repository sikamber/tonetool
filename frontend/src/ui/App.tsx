import { useState, type ReactNode } from "react";
import { useLogout, usePieces, useSession } from "../api/hooks";
import type { PieceSummary, SessionStatus } from "../api/types";
import { LanguageSelect } from "../i18n/LanguageSelect";
import { useT } from "../i18n/I18nProvider";
import { LoginPage } from "./LoginPage";
import { ManagePage } from "./ManagePage";
import { PieceVoicePicker } from "./PieceVoicePicker";
import { PlayerPage } from "./PlayerPage";
import { hrefForRoute, navigate, useRoute } from "./route";

function Shell({ children, session }: { children: ReactNode; session?: SessionStatus }) {
  const t = useT();
  const logout = useLogout();
  const route = useRoute();
  const link = (page: "player" | "manage") =>
    `rounded-md px-3 py-1.5 text-sm ${route.page === page ? "bg-zinc-800 text-zinc-50" : "text-zinc-400 hover:text-zinc-200"}`;
  return (
    <div className="mx-auto max-w-4xl px-4 py-4 sm:py-8">
      {/* only the manage page has a header: the player has none, so it takes no room on a phone */}
      {route.page === "manage" && (
      <header className="mb-6 flex items-center justify-end gap-4">
        {/* the manage page is not offered on the player (it is for the person who looks after the library, at #/manage); there is a way back from it */}
        {session && route.page === "manage" && (
          <nav className="flex gap-1" aria-label={t("nav.label")}>
            <a href={hrefForRoute({ page: "player", pieceId: null })} className={link("player")}>
              {t("nav.player")}
            </a>
            <a href={hrefForRoute({ page: "manage", pieceId: null })} className={link("manage")} aria-current="page">
              {t("nav.manage")}
            </a>
          </nav>
        )}
        {session?.auth_required && session.authenticated && (
          <div className="flex items-center gap-3 text-sm text-zinc-400">
            <span>{session.username}</span>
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
      </header>
      )}
      {children}
      {/* a player with a piece open has the language in its settings popup, and no room for a footer */}
      {!(route.page === "player" && route.pieceId !== null) && (
        <footer className="mt-10 flex justify-end">
          <LanguageSelect />
        </footer>
      )}
    </div>
  );
}

/** Asks who the user is first, and shows the login page instead of the library if need be. */
export function App() {
  const t = useT();
  const session = useSession();
  if (session.isPending) return <Shell><p className="text-zinc-400">{t("app.loading")}</p></Shell>;
  if (session.isError) return <Shell><p className="text-red-400">{t("app.serverError", { message: session.error.message })}</p></Shell>;
  if (session.data.auth_required && !session.data.authenticated) return <Shell><LoginPage /></Shell>;
  return (
    <Shell session={session.data}>
      <Library />
    </Shell>
  );
}

function Library() {
  const route = useRoute();
  return route.page === "manage" ? <ManagePage pieceId={route.pieceId} /> : <PlayerRoute pieceId={route.pieceId} />;
}

/** The start page: choose a piece and then its voice (see `PieceVoicePicker`). */
function StartPage({ pieces, onChoose }: { pieces: PieceSummary[]; onChoose: (id: string, trackId: string) => void }) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  return <PieceVoicePicker pieces={pieces} pickedId={pickedId} onPick={setPickedId} onChoose={onChoose} />;
}

function PlayerRoute({ pieceId }: { pieceId: string | null }) {
  const t = useT();
  const pieces = usePieces();
  // the voice chosen along with a piece, for the piece to start with (the page is made anew for each piece)
  const [chosenVoice, setChosenVoice] = useState<{ pieceId: string; trackId: string } | null>(null);
  const select = (id: string, trackId: string | null = null) => {
    setChosenVoice(trackId === null ? null : { pieceId: id, trackId });
    navigate({ page: "player", pieceId: id });
  };

  // A hash can name a piece that no longer exists (renamed in the config): ignore it, and don't
  // start loading before the list is known.
  const current = pieces.data?.find((p) => p.id === pieceId && p.error == null) ?? null;

  return (
    <>
      {pieces.isPending && <p className="text-zinc-400">{t("app.loadingPieces")}</p>}
      {pieces.isError && <p className="text-red-400">{t("app.piecesError", { message: pieces.error.message })}</p>}
      {/* with a piece open, choosing another piece is in the header of the player; the list is for starting */}
      {pieces.data && !current && <StartPage pieces={pieces.data} onChoose={select} />}
      {pieces.data && current && (
        <PlayerPage
          key={current.id}
          summary={current}
          pieces={pieces.data}
          onSelect={select}
          initialVoice={chosenVoice?.pieceId === current.id ? chosenVoice.trackId : null}
        />
      )}
    </>
  );
}
