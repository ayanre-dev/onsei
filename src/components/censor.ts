// Thumbnail censor maths (CLAUDE.md 5.6). Pure, so it can be tested without native modules.

export const MAX_BLUR = 40;

/** Blur radius for a censor percentage; null = don't load the image at all. Peeking shows it clear. */
export function blurFor(pct: number, peeking = false): number | null {
  if (peeking) return 0;
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  if (p >= 100) return null;
  return Math.round((p / 100) * MAX_BLUR);
}
