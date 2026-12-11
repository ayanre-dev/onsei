import TrackPlayer from 'react-native-track-player';
import type { Chapter } from '../types';
import { createSeekGuard } from './seekGuard';
import { player } from './state';
import { streamBlocked } from './streamGuard';

/** The ONLY way to seek: scrubber, chapter taps, jumps and lock screen all come through here. */
export const guardedSeek = createSeekGuard((sec) => {
  // A seek makes AVPlayer fetch from the media host: never while its breaker is open (D62).
  if (streamBlocked()) return;
  const { duration } = player.get();
  const max = duration > 1 ? duration - 1 : Infinity;
  void TrackPlayer.seekTo(Math.max(0, Math.min(sec, max)));
});

export function currentChapterIndex(chapters: Chapter[], position: number): number {
  let idx = 0;
  for (let i = 0; i < chapters.length; i++) if (chapters[i].start <= position + 0.25) idx = i;
  return idx;
}

export function nextChapter(): void {
  const { chapters, position } = player.get();
  const i = currentChapterIndex(chapters, position);
  if (i + 1 < chapters.length) guardedSeek(chapters[i + 1].start);
}

/** Like a CD player: >3 s into a chapter goes to its start, otherwise the previous one. */
export function previousChapter(): void {
  const { chapters, position } = player.get();
  const i = currentChapterIndex(chapters, position);
  const target = position - (chapters[i]?.start ?? 0) > 3 || i === 0 ? i : i - 1;
  guardedSeek(chapters[target]?.start ?? 0);
}

export function jump(by: number): void {
  guardedSeek(player.get().position + by);
}
