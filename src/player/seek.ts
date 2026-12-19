import TrackPlayer from 'react-native-track-player';
import type { Chapter } from '../types';
import { createSeekGuard } from './seekGuard';
import { activeStream, type LoadedStream, player } from './state';
import { streamBlocked } from './streamGuard';

const throttledSeek = createSeekGuard(({ sec, stream }: { sec: number; stream: LoadedStream }) => {
  const state = player.get();
  // The trailing seek belongs to the stream that received the gesture.
  if (activeStream(state) !== stream || streamBlocked(stream.mediaUrl)) return;
  const max = state.duration > 1 ? state.duration - 1 : Infinity;
  void TrackPlayer.seekTo(Math.max(0, Math.min(sec, max))).catch(() => {});
});

/** Scrubber, chapter taps, jumps and lock screen all come through here. */
export function guardedSeek(sec: number): void {
  const stream = activeStream(player.get());
  if (stream && Number.isFinite(sec)) throttledSeek({ sec, stream });
}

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
