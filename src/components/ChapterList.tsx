// The loaded work's tracks, inside the player's track sheet. A tap goes through guardedSeek.

import type { ComponentProps } from 'react';
import { type Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { currentChapterIndex, guardedSeek } from '../player/seek';
import { usePlayer } from '../player/state';
import { pad } from '../theme';
import type { Chapter } from '../types';
import { TrackRow, trackLength } from './TrackRow';

export function ChapterList({
  gesture,
  onScroll,
  bottom,
}: {
  /** The list's own scrolling, so the sheet's swipe can run beside it. */
  gesture: ReturnType<typeof Gesture.Native>;
  onScroll: ComponentProps<typeof Animated.FlatList>['onScroll'];
  bottom: number;
}) {
  const chapters = usePlayer((s) => s.chapters);
  const duration = usePlayer((s) => s.duration);
  const active = usePlayer((s) => currentChapterIndex(s.chapters, s.position));
  return (
    <GestureDetector gesture={gesture}>
    <Animated.FlatList<Chapter>
      data={chapters}
      extraData={`${active}|${duration}`}
      keyExtractor={(ch, i) => `${i}-${ch.start}`}
      // The sheet, not a bounce, answers a pull at the top of the list.
      bounces={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingHorizontal: pad - 8, paddingBottom: bottom }}
      renderItem={({ item, index }) => (
        <TrackRow
          chapter={item}
          index={index}
          length={trackLength(chapters, index, duration)}
          active={index === active}
          onPress={() => guardedSeek(item.start)}
        />
      )}
    />
    </GestureDetector>
  );
}
