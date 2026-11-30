#!/usr/bin/env node
/**
 * Downloads the instrument samples into public/samples, so that the app serves them itself instead
 * of fetching them from other people's hosts. What to fetch, from where, and each file's SHA-256 is
 * in samples.json. A file that is already there and matches is not fetched again, so this is cheap
 * to run before every dev server and build (see the `predev` and `prebuild` scripts).
 *
 *   node scripts/fetch-samples.mjs          fetch what is missing or wrong; fail on a hash mismatch
 *   node scripts/fetch-samples.mjs --pin    also record the hash of files the manifest has none for
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = join(root, "samples.json");
const destination = join(root, "public", "samples");
const pin = process.argv.includes("--pin");
const CONCURRENCY = 6;
const ATTEMPTS = 3;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const readIfThere = (path) => readFile(path).catch(() => null);

/**
 * The name a file is stored under: the host's name with "#" written "s" (the sharps: "Mp A#2" is "Mp As2").
 * A "#" cannot be in a URL path, and servers disagree about its escaped form: Vite's dev server answers
 * "Mp%20A%232.ogg" with its index page instead of the file, which turned every note on a sharp's sample
 * silent. The app asks for the same names (see `fetchSample` in src/audio/instruments/samples.ts).
 */
const localName = (name) => name.replaceAll("#", "s");

/** The URL of a file: its name with the characters that need escaping in a path escaped. */
const urlOf = (base, name) => base + name.split("/").map(encodeURIComponent).join("/");

async function download(url) {
  let failure;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      failure = error;
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
  throw new Error(`${url}: ${failure.message}`);
}

/** Makes sure one file is in place. Returns "present", "fetched" or "pinned"; throws if it cannot be right. */
async function ensure(group, name, manifestHashes) {
  const target = join(destination, group.dest, localName(name));
  const expected = manifestHashes[name];
  const existing = await readIfThere(target);
  if (existing && expected && sha256(existing) === expected) return "present";
  const bytes = await download(urlOf(group.base, name));
  const actual = sha256(bytes);
  if (expected && actual !== expected) {
    throw new Error(`${group.base}${name}: expected sha256 ${expected} but got ${actual}; the host changed the file`);
  }
  if (!expected) {
    if (!pin) throw new Error(`${group.dest}/${name} has no hash in samples.json; run with --pin to record it`);
    manifestHashes[name] = actual;
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(`${target}.part`, bytes);
  await rename(`${target}.part`, target); // never leave half a file behind
  return expected ? "fetched" : "pinned";
}

/** Removes files with a "#" in the name that earlier versions of this script stored: nothing asks for them any more. */
async function removeStale(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true }).catch(() => [])) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await removeStale(path);
    else if (entry.name.includes("#")) await rm(path);
  }
}

const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const jobs = manifest.groups.flatMap((group) => Object.keys(group.files).map((name) => ({ group, name })));
const counts = { present: 0, fetched: 0, pinned: 0 };
let next = 0;
const worker = async () => {
  while (next < jobs.length) {
    const { group, name } = jobs[next++];
    counts[await ensure(group, name, group.files)] += 1;
  }
};

try {
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await removeStale(destination);
} catch (error) {
  console.error(`samples: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (counts.pinned > 0) await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}
if (!process.exitCode) {
  const parts = Object.entries(counts).filter(([, n]) => n > 0).map(([what, n]) => `${n} ${what}`);
  console.log(`samples: ${jobs.length} files (${parts.join(", ")})`);
}
