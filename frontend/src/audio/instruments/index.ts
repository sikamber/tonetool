import { SplendidGrandPiano } from "smplr";
import { JOINED_VELOCITY, SampledInstrument, STRIKE_VELOCITY } from "./sampled";
import { PIANO_SAMPLES_URL } from "./samples";
import type { Instrument } from "./types";

export type { Instrument, InstrumentVoice, NoteEvent } from "./types";

/**
 * Every instrument the mixer offers. The `level` of each (third argument) evens out loudness, so that
 * switching instruments changes the timbre and not the volume: the piano's first half second comes out at
 * about -20 dB RMS.
 *
 * Only instruments whose notes can be held as long as the score asks belong here, which a piano does by
 * itself (its notes die away). A sustained instrument (organ, flute, choir, strings) needs samples with good
 * loop points, which the soundfonts we tried did not have: the flute's loop data lay beyond the end of its
 * samples, and both held notes beat.
 */
export const INSTRUMENTS: readonly Instrument[] = [
  new SampledInstrument("piano", "Grand piano", 1.8, (ctx, options) =>
    // one velocity layer (about 3 MB) instead of all four
    SplendidGrandPiano(ctx, {
      ...options,
      baseUrl: PIANO_SAMPLES_URL,
      decayTime: 0.12,
      notesToLoad: { velocityRange: [JOINED_VELOCITY, STRIKE_VELOCITY] },
    }),
  ),
];

/** What every voice plays until it is changed, and in the practice-set export. */
export const DEFAULT_INSTRUMENT_ID = "piano";

export function instrumentById(id: string): Instrument {
  const found = INSTRUMENTS.find((i) => i.id === id);
  if (!found) throw new Error(`no instrument ${JSON.stringify(id)}; have ${INSTRUMENTS.map((i) => i.id)}`);
  return found;
}
