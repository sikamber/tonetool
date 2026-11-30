import { LAYERS } from "smplr";
import { describe, expect, it } from "vitest";
import { DEFAULT_INSTRUMENT_ID, INSTRUMENTS, instrumentById } from "./index";
import { JOINED_VELOCITY, STRIKE_VELOCITY } from "./sampled";
import samples from "../../../samples.json";

describe("INSTRUMENTS", () => {
  it("has unique ids and labels, and the default among them", () => {
    expect(new Set(INSTRUMENTS.map((i) => i.id)).size).toBe(INSTRUMENTS.length);
    expect(new Set(INSTRUMENTS.map((i) => i.label)).size).toBe(INSTRUMENTS.length);
    expect(instrumentById(DEFAULT_INSTRUMENT_ID).id).toBe(DEFAULT_INSTRUMENT_ID);
  });

  it("rejects an unknown id, naming the ones there are", () => {
    expect(() => instrumentById("kazoo")).toThrow(/piano/);
  });
});

/** samples.json is what scripts/fetch-samples.mjs puts in public/samples; the instruments must find everything they ask for there. */
describe("the samples we serve", () => {
  const manifest = samples as unknown as { groups: { dest: string; files: Record<string, string | null> }[] };
  const files = (dest: string) => new Set(manifest.groups.filter((g) => g.dest === dest).flatMap((g) => Object.keys(g.files)));

  it("have a pinned hash each", () => {
    for (const group of manifest.groups) for (const [name, hash] of Object.entries(group.files)) expect(hash, name).toMatch(/^[0-9a-f]{64}$/);
  });

  it("include every piano sample smplr loads for the velocities we play, in both formats", () => {
    const wanted = LAYERS.filter((l) => l.vel_range[0]! <= STRIKE_VELOCITY && l.vel_range[1]! >= JOINED_VELOCITY).flatMap((l) => l.samples.map(([, name]) => name));
    expect(wanted.length).toBeGreaterThan(40);
    const have = files("piano");
    for (const name of wanted) for (const format of ["ogg", "m4a"]) expect(have.has(`${name}.${format}`), `${name}.${format}`).toBe(true);
    expect(have.size).toBe(wanted.length * 2); // and nothing else is fetched
  });
});
