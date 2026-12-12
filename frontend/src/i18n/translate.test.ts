import { describe, expect, it } from "vitest";
import { da } from "./da";
import { en } from "./en";
import { english, LOCALES, pickLocale, translator } from "./translate";

const slots = (message: unknown): string[] =>
  [...JSON.stringify(message).matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

describe("translator", () => {
  it("fills in slots and leaves unknown ones showing", () => {
    expect(english("auth.signedInAs", { name: "Kim" })).toBe("Signed in as Kim");
    expect(english("auth.signedInAs")).toBe("Signed in as {name}");
  });

  it("chooses the plural form by count", () => {
    expect(english("edit.tempoMarks", { count: 1 })).toBe("1 tempo mark");
    expect(english("edit.tempoMarks", { count: 0 })).toBe("0 tempo marks");
    expect(translator("da")("edit.tempoMarks", { count: 2 })).toBe("2 tempomærker");
  });

  it("speaks Danish", () => {
    expect(translator("da")("auth.logOut")).toBe("Log ud");
  });
});

describe("catalogs", () => {
  it("have the same keys in every language", () => {
    expect(Object.keys(da).sort()).toEqual(Object.keys(en).sort());
  });

  it.each(Object.keys(en) as (keyof typeof en)[])("%s has the same slots in every language", (key) => {
    expect(slots(da[key])).toEqual(slots(en[key]));
  });
});

describe("pickLocale", () => {
  it("takes the first supported language by its main part", () => {
    expect(pickLocale(["sv-SE", "da-DK", "en"])).toBe("da");
    expect(pickLocale(["en-GB"])).toBe("en");
  });

  it("falls back to English", () => {
    expect(pickLocale(["de", "fr"])).toBe("en");
    expect(pickLocale([])).toBe("en");
  });

  it("only offers languages that have a catalog", () => {
    expect(LOCALES.every((l) => translator(l)("auth.logIn") !== "")).toBe(true);
  });
});
