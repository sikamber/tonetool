import { describe, expect, it } from "vitest";
import { hashForRoute, parseRoute, type Route } from "./route";

describe("routes", () => {
  it("reads the player, with and without a piece", () => {
    expect(parseRoute("")).toEqual({ page: "player", pieceId: null });
    expect(parseRoute("#")).toEqual({ page: "player", pieceId: null });
    expect(parseRoute("#Juletr%C3%A6et")).toEqual({ page: "player", pieceId: "Juletræet" });
  });

  it("reads the manage page, with and without a piece", () => {
    expect(parseRoute("#/manage")).toEqual({ page: "manage", pieceId: null });
    expect(parseRoute("#/manage/")).toEqual({ page: "manage", pieceId: null });
    expect(parseRoute("#/manage/Juletr%C3%A6et")).toEqual({ page: "manage", pieceId: "Juletræet" });
  });

  it("round-trips, even for an id that looks like the manage page", () => {
    const routes: Route[] = [
      { page: "player", pieceId: null },
      { page: "player", pieceId: "simple" },
      { page: "player", pieceId: "/manage" },
      { page: "manage", pieceId: null },
      { page: "manage", pieceId: "blåbær-på/ærø" },
    ];
    for (const route of routes) expect(parseRoute(hashForRoute(route))).toEqual(route);
  });
});
