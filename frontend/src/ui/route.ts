import { useSyncExternalStore } from "react";
import { hashForPieceId, pieceIdFromHash } from "./pieceHash";

/**
 * Where the app is, kept in the URL hash so it needs no server support and survives a reload.
 *
 * - `#<id>`: the player, with a piece open (`#`: the player, no piece chosen)
 * - `#/manage`, `#/manage/<id>`: the page for importing and editing pieces. Piece ids are
 *   percent-encoded, so a "/" never starts one and the two kinds of hash cannot be confused.
 */
export type Route = { page: "player" | "manage"; pieceId: string | null };

const MANAGE = "#/manage";

export function parseRoute(hash: string): Route {
  if (hash === MANAGE || hash.startsWith(`${MANAGE}/`)) {
    return { page: "manage", pieceId: pieceIdFromHash(hash.slice(MANAGE.length + 1)) };
  }
  return { page: "player", pieceId: pieceIdFromHash(hash) };
}

/** The hash for a route (empty for the player with no piece). */
export function hashForRoute({ page, pieceId }: Route): string {
  if (page === "manage") return pieceId === null ? MANAGE : `${MANAGE}/${encodeURIComponent(pieceId)}`;
  return pieceId === null ? "" : hashForPieceId(pieceId);
}

/** An `href` for a link to a route. */
export const hrefForRoute = (route: Route): string => hashForRoute(route) || "#";

/** Go to a route. `replace` leaves no history entry for the place being left. */
export function navigate(route: Route, { replace = false } = {}): void {
  const hash = hashForRoute(route);
  if (replace) {
    history.replaceState(null, "", location.pathname + location.search + hash);
    window.dispatchEvent(new HashChangeEvent("hashchange")); // replaceState fires none
  } else {
    location.hash = hash; // fires hashchange itself
  }
}

const subscribe = (listener: () => void): (() => void) => {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
};

/** The current route; the component re-renders when it changes. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return parseRoute(hash);
}
