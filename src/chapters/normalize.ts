import type { Chapter } from '../types';
import type { RawChapter } from './id3';

/**
 * Sort by start, drop duplicate starts, clamp to duration, drop zero-length.
 * Empty → a single "Full track" chapter. `durationSec` may be 0 (unknown yet).
 */
export function normalizeChapters(raw: RawChapter[], durationSec = 0): Chapter[] {
  const durMs = durationSec > 0 ? durationSec * 1000 : Infinity;
  const sorted = [...raw]
    .filter((c) => Number.isFinite(c.startMs) && c.startMs < durMs)
    .sort((a, b) => a.startMs - b.startMs);

  const out: Chapter[] = [];
  for (const c of sorted) {
    if (out.length && out[out.length - 1].start === c.startMs / 1000) continue;
    out.push({ title: c.title || `Chapter ${out.length + 1}`, start: c.startMs / 1000 });
  }
  // Drop zero-length: a chapter whose start equals the next one's or the end.
  const filtered = out.filter((c, i) => {
    const next = out[i + 1]?.start ?? durMs / 1000;
    return next - c.start > 0;
  });
  if (filtered.length === 0) return [{ title: 'Full track', start: 0 }];
  return filtered;
}
