import type { Key } from "../api/types"
import { english, type Translate } from "../i18n/translate"

/** Tonics offered when choosing a key (flats and sharps spelled the way people write them). */
export const TONICS = ["C", "C#", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B"] as const

const NATURAL_PITCH_CLASSES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const ACCIDENTAL_SHIFT: Record<string, number> = { "": 0, "#": 1, "b": -1 }

/** Pitch class (0-11, C = 0) of a tonic spelled like "Bb" or "F#". */
export function tonicPitchClass(tonic: string): number {
  const naturalPitchClass = NATURAL_PITCH_CLASSES[tonic.charAt(0)]
  const accidentalPitchShift = ACCIDENTAL_SHIFT[tonic.charAt(1)]

  if (tonic.length > 2 || naturalPitchClass === undefined || accidentalPitchShift === undefined) {
    throw new Error(`not a tonic: ${JSON.stringify(tonic)}`)
  }

  return (naturalPitchClass + accidentalPitchShift + 12) % 12 // +12 because Cb would otherwise give -1
}

/** "Bb major", or "no key". */
export function keyLabel(key: Key | null | undefined, t: Translate = english): string {
  return key ? `${key.tonic} ${t(key.mode === "minor" ? "key.minor" : "key.major")}` : t("key.none")
}
