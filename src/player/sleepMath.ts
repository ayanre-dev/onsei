// Sleep-timer maths. Pure (no React / RNTP), so it is unit-tested.

import type { Chapter } from '../types';
import { t } from '../i18n';

/** Fade-out length before the timer stops playback. */
export const TIME_FADE_SEC = 30;
export const CHAPTER_FADE_SEC = 8;
/** A position change bigger than this between ticks is a seek, not playback. */
export const SEEK_JUMP_SEC = 5;

/**
 * Where the chapter that contains `position` ends (seconds): the next chapter's start, or the
 * track's end. Without real chapters that is the end of the track. null = not known yet.
 */
export function chapterEnd(chapters: readonly Chapter[], position: number, duration: number): number | null {
  const starts = chapters
    .map((c) => c.start)
    .filter((s) => Number.isFinite(s))
    .sort((a, b) => a - b);
  const next = starts.find((s) => s > position + 0.5);
  if (next != null) return next;
  return duration > 0 ? duration : null;
}

/** Volume during the fade: 1 until `fadeSec` remain, then down to 0 (eased so the end is gentle). */
export function fadeVolume(remainingSec: number, fadeSec: number): number {
  if (!(remainingSec < fadeSec)) return 1;
  if (remainingSec <= 0) return 0;
  const t = remainingSec / fadeSec;
  return Math.round(t * t * 100) / 100;
}

/** "23:14" / "1:05:00" for a countdown. */
export function fmtCountdown(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Listened to this much of a work → it counts as finished (Library label, taste, dimming). */
export const FINISH_FRACTION = 0.75;

/**
 * Library progress: fraction 0..1 and a short label. Finished = past 75 %; the bar still shows
 * where you are (with the time left) until the last 30 s.
 */
export function listenProgress(
  position: number | undefined,
  duration: number | undefined,
  chapterStarts?: readonly number[],
): {
  fraction: number;
  label: string | null;
} {
  const pos = position && position > 0 ? position : 0;
  // "Track 5/12": which chapter the saved position is in (works with several tracks only).
  const starts = chapterStarts && chapterStarts.length > 1 ? chapterStarts : null;
  const track = starts
    ? t('prog.track', { i: Math.max(1, starts.filter((s) => s <= pos + 0.5).length), n: starts.length })
    : '';
  if (!duration || duration <= 0) return { fraction: 0, label: pos > 0 ? track + t('prog.in', { time: fmtCountdown(pos) }) : null };
  if (pos >= duration - 30) return { fraction: 1, label: t('prog.finished') };
  if (pos >= duration * FINISH_FRACTION)
    return { fraction: Math.min(1, pos / duration), label: `${t('prog.finished')} · ${t('prog.left', { time: fmtCountdown(duration - pos) })}` };
  if (pos <= 0) return { fraction: 0, label: starts ? t('prog.tracks', { n: starts.length }) : null };
  return { fraction: Math.min(1, pos / duration), label: track + t('prog.left', { time: fmtCountdown(duration - pos) }) };
}
