import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { PieceSummary } from "../api/types";
import { makePiece } from "../music/testPieces";
import { PieceFiles } from "./pieceFiles";

const piece = (title: string) => ({ ...makePiece({ bars: [{ notes: { T0: [[60, 0, 4]] } }], sections: [[[0, 0]]] }), title });
const summary = (id: string, error: string | null = null): PieceSummary => ({
  id,
  title: `Title of ${id}`,
  tracks: [],
  section_count: 1,
  measure_count: 1,
  origin: "library",
  error,
});

describe("PieceFiles names", () => {
  it("names a piece file after its id", () => {
    expect(PieceFiles.fileName("Juletræet")).toBe("Juletræet.piece.json");
  });

  it("finds the id in a file name, without folders or either suffix", () => {
    expect(PieceFiles.idFromFileName("Juletræet.piece.json")).toBe("Juletræet");
    expect(PieceFiles.idFromFileName("simple.json")).toBe("simple");
    expect(PieceFiles.idFromFileName("backup/2026/simple.PIECE.JSON")).toBe("simple");
    expect(PieceFiles.idFromFileName("C:\\music\\my-song.piece.json")).toBe("my-song");
    expect(PieceFiles.idFromFileName("noextension")).toBe("noextension");
  });

  it("round-trips an id through a file name", () => {
    for (const id of ["simple", "blåbær-på-ærø", "a.b"]) expect(PieceFiles.idFromFileName(PieceFiles.fileName(id))).toBe(id);
  });
});

describe("PieceFiles export", () => {
  const files = new PieceFiles(async (id) => piece(`Piece ${id}`));

  it("exports a piece as the JSON document, readable again", async () => {
    const file = await files.exportPiece("simple");
    expect(file).toMatchObject({ name: "simple.piece.json", mime: "application/json" });
    expect(JSON.parse(strFromU8(file.bytes))).toEqual(piece("Piece simple"));
  });

  it("exports the library as a zip with one file per piece, skipping the ones that cannot be read", async () => {
    const { file, skipped } = await files.exportLibrary([summary("a"), summary("broken", "bad file"), summary("b")]);
    expect(file.name).toMatch(/^tonetool-library-\d{4}-\d{2}-\d{2}\.zip$/);
    const entries = unzipSync(file.bytes);
    expect(Object.keys(entries).sort()).toEqual(["a.piece.json", "b.piece.json"]);
    expect(JSON.parse(strFromU8(entries["b.piece.json"]!)).title).toBe("Piece b");
    expect(skipped).toEqual(["Title of broken: bad file"]);
  });

  it("reports progress", async () => {
    const seen: number[] = [];
    await files.exportLibrary([summary("a"), summary("b")], (done) => seen.push(done));
    expect(seen).toEqual([0, 1, 2]);
  });
});

describe("PieceFiles.readUploads", () => {
  const json = (name: string, text = "{}") => new File([text], name, { type: "application/json" });
  const zip = (entries: Record<string, string>) =>
    new File([zipSync(Object.fromEntries(Object.entries(entries).map(([n, t]) => [n, strToU8(t)]))) as BlobPart], "library.zip");

  it("takes json files as they are, with the id from the name", async () => {
    const { uploads, problems } = await PieceFiles.readUploads([json("a.piece.json"), json("Juletræet.json")]);
    expect(uploads.map((u) => [u.id, u.name])).toEqual([["a", "a.piece.json"], ["Juletræet", "Juletræet.json"]]);
    expect(problems).toEqual([]);
  });

  it("opens a zip, including piece files in folders, and ignores other entries", async () => {
    const file = zip({ "a.piece.json": '{"x":1}', "old/b.piece.json": "{}", "notes.txt": "hi", "__MACOSX/._a.piece.json": "junk" });
    const { uploads, problems } = await PieceFiles.readUploads([file]);
    expect(uploads.map((u) => u.id).sort()).toEqual(["a", "b"]);
    expect(await uploads.find((u) => u.id === "a")!.file.text()).toBe('{"x":1}');
    expect(problems).toEqual([]);
  });

  it("round-trips a library export", async () => {
    const files = new PieceFiles(async (id) => piece(`Piece ${id}`));
    const { file } = await files.exportLibrary([summary("a"), summary("b")]);
    const { uploads } = await PieceFiles.readUploads([new File([file.bytes as BlobPart], file.name)]);
    expect(uploads.map((u) => u.id)).toEqual(["a", "b"]);
    expect(JSON.parse(await uploads[1]!.file.text()).title).toBe("Piece b");
  });

  it("names what it left out", async () => {
    const { uploads, problems } = await PieceFiles.readUploads([
      json("a.piece.json"),
      new File(["x"], "score.musicxml"),
      json("sub/a.json"), // the same id as the first
      zip({ "readme.txt": "nothing here" }),
      new File(["not a zip"], "broken.zip"),
    ]);
    expect(uploads.map((u) => u.id)).toEqual(["a"]);
    expect(problems).toEqual([
      "score.musicxml: not a piece file (.json) or a zip of them",
      'sub/a.json: another file is already for the piece "a"',
      "library.zip: no piece files (.json) in it",
      "broken.zip: not a readable zip file",
    ]);
  });
});
