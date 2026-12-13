import { FlashList } from '@shopify/flash-list';
import { Pressable, StyleSheet, Text } from 'react-native';
import { currentChapterIndex, guardedSeek } from '../player/seek';
import { c } from '../theme';
import type { Chapter } from '../types';
import { fmtTime } from './Scrubber';
import { useT } from '../i18n';
import { showFullTitle } from './FullTitle';

export function ChapterList({ chapters, position }: { chapters: Chapter[]; position: number }) {
  const active = currentChapterIndex(chapters, position);
  const t = useT();
  return (
    <FlashList
      data={chapters}
      extraData={active}
      keyExtractor={(ch, i) => `${i}-${ch.start}`}
      renderItem={({ item, index }) => (
        <Pressable
          onPress={() => guardedSeek(item.start)}
          onLongPress={() => showFullTitle(item.title === 'Full track' ? t('fullTrack') : item.title)}
          style={({ pressed }) => [s.row, pressed && { backgroundColor: c.raised }]}
        >
          <Text style={[s.num, index === active && s.on]}>{index + 1}</Text>
          <Text style={[s.title, index === active && s.on]} numberOfLines={1}>
            {item.title === 'Full track' ? t('fullTrack') : item.title}
          </Text>
          <Text style={s.time}>{fmtTime(item.start)}</Text>
        </Pressable>
      )}
    />
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomColor: c.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  num: { color: c.faint, width: 24, fontVariant: ['tabular-nums'] },
  title: { color: c.muted, flex: 1, fontSize: 15 },
  on: { color: c.text, fontWeight: '600' },
  time: { color: c.faint, fontSize: 12, fontVariant: ['tabular-nums'] },
});
