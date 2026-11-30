import { describe, expect, it } from "vitest";
import { fetchSample } from "./samples";

const audio = () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/ogg" } });

describe("fetchSample", () => {
  it("asks for a sharp's file by the name it is stored under, without the #", async () => {
    const asked: string[] = [];
    await fetchSample("/samples/piano/Mp%20A%232.ogg", async (url) => (asked.push(String(url)), audio()));
    await fetchSample("/samples/piano/Mp A#4.ogg", async (url) => (asked.push(String(url)), audio()));
    expect(asked).toEqual(["/samples/piano/Mp%20As2.ogg", "/samples/piano/Mp As4.ogg"]);
  });

  it("leaves other names alone", async () => {
    const asked: string[] = [];
    await fetchSample("/samples/piano/Mp%20A2.ogg", async (url) => (asked.push(String(url)), audio()));
    expect(asked).toEqual(["/samples/piano/Mp%20A2.ogg"]);
  });

  it("fails on a web page where audio should be, as a dev server answers for a file it cannot find", async () => {
    const page = async () => new Response("<!doctype html>", { headers: { "content-type": "text/html" } });
    await expect(fetchSample("/samples/piano/Mp%20G%232.ogg", page)).rejects.toThrow(/web page.*text\/html/);
  });

  it("fails on an error status, naming the file", async () => {
    const missing = async () => new Response("no", { status: 404, statusText: "Not Found" });
    await expect(fetchSample("/samples/piano/Mp%20B2.ogg", missing)).rejects.toThrow(/Mp%20B2\.ogg: 404/);
  });

  it("tries once more when the request does not get through, and then gives up", async () => {
    let calls = 0;
    const flaky = async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("network");
      return audio();
    };
    await fetchSample("/samples/piano/Mp%20B2.ogg", flaky);
    expect(calls).toBe(2);
    await expect(fetchSample("/x.ogg", async () => { throw new TypeError("down"); })).rejects.toThrow("down");
  });
});
