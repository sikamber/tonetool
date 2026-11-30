/**
 * The voice of a piece that is called `label` (without regard to case), or null if it has none: so that
 * going to another piece keeps the voice (Alto stays Alto) where the new piece has one of that name.
 */
export function voiceNamed(tracks: readonly { id: string; label: string }[], label: string | undefined): string | null {
  if (!label) return null;
  const wanted = label.trim().toLowerCase();
  return tracks.find((t) => t.label.trim().toLowerCase() === wanted)?.id ?? null;
}
