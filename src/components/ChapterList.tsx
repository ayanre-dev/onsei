import { FlashList } from '@shopify/flash-list';
import { currentChapterIndex, guardedSeek } from '../player/seek';
import { pad } from '../theme';
import type { Chapter } from '../types';
import { TrackRow, trackLength } from './TrackRow';

export function ChapterList({
  chapters,
  position,
  duration,
  disabled,
}: {
  chapters: Chapter[];
  position: number;
  duration?: number;
  /** Another work is loaded: a tap must not move that one. */
  disabled?: boolean;
}) {
  const active = disabled ? -1 : currentChapterIndex(chapters, position);
  return (
    <FlashList
      data={chapters}
      extraData={`${active}|${duration}`}
      keyExtractor={(ch, i) => `${i}-${ch.start}`}
      contentContainerStyle={{ paddingHorizontal: pad - 8, paddingBottom: 16 }}
      renderItem={({ item, index }) => (
        <TrackRow
          chapter={item}
          index={index}
          length={trackLength(chapters, index, duration)}
          active={index === active}
          onPress={disabled ? undefined : () => guardedSeek(item.start)}
        />
      )}
    />
  );
}
