/**
 * Where the instrument samples are: the app's own `public/samples`, put there by
 * `scripts/fetch-samples.mjs` (see `samples.json` for what, and where it comes from).
 */
export const SAMPLES_URL = `${import.meta.env.BASE_URL}samples`;

export const PIANO_SAMPLES_URL = `${SAMPLES_URL}/piano`;

/**
 * Fetches one sample for smplr. Sample files are stored without "#" in their names ("Mp A#2" is "Mp As2",
 * see `scripts/fetch-samples.mjs`): servers disagree about how to read an escaped "#", and Vite's dev
 * server answered with the app's index page, which smplr then failed to decode, with only a console
 * warning, so every note on that sample was silently left out.
 *
 * It also refuses what is not a sample, so that a failure is an error where it happens (an export says
 * so) and not a note that is quietly missing: a failed request, and a web page where audio should be.
 * A request that fails to get through is tried once more.
 */
export async function fetchSample(url: string, fetcher: typeof fetch = fetch): Promise<Response> {
  const address = url.replace(/%23|#/g, "s");
  let response: Response;
  try {
    response = await fetcher(address);
  } catch {
    response = await fetcher(address);
  }
  if (!response.ok) throw new Error(`could not load the sample ${address}: ${response.status} ${response.statusText}`.trim());
  const type = response.headers.get("content-type") ?? "";
  if (type.startsWith("text/")) throw new Error(`could not load the sample ${address}: the server sent a web page (${type}), not audio`);
  return response;
}
