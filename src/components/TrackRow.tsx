// One numbered track (D76), shared by the player's track sheet and the item screen.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { State, usePlaybackState } from 'react-native-track-player';
import { c } from '../theme';
import type { Chapter } from '../types';
import { useT } from '../i18n';
import { showFullTitle } from './FullTitle';
import { Icon } from './Icon';
import { fmtTime } from './Scrubber';

/** How long track `i` is (null while the length of the last one isn't known). */
export function trackLength(chapters: readonly Chapter[], i: number, duration: number | undefined): number | null {
  const len = (chapters[i + 1]?.start ?? duration ?? 0) - chapters[i].start;
  return len > 0 ? len : null;
}

export function TrackRow({
  chapter,
  index,
  length,
  active,
  onPress,
}: {
  chapter: Chapter;
  index: number;
  length: number | null;
  active: boolean;
  onPress?: () => void;
}) {
  const t = useT();
  const playing = usePlaybackState().state === State.Playing;
  const title = chapter.title === 'Full track' ? t('fullTrack') : chapter.title;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={() => showFullTitle(title)}
      style={({ pressed }) => [s.row, active && s.rowOn, pressed && onPress ? s.rowPressed : null]}
    >
      <View style={s.lead}>
        {active ? <Icon name="playing" size={17} moving={playing} /> : <Text style={s.num}>{String(index + 1).padStart(2, '0')}</Text>}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.title, active && s.on]} numberOfLines={2}>
          {title}
        </Text>
        {length != null ? <Text style={s.time}>{fmtTime(length)}</Text> : null}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12 },
  rowOn: { backgroundColor: c.raised },
  rowPressed: { backgroundColor: c.border },
  lead: { width: 28, alignItems: 'center' },
  num: { color: c.faint, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  title: { color: c.text, fontSize: 15, lineHeight: 20 },
  on: { fontWeight: '600' },
  time: { color: c.muted, fontSize: 12, marginTop: 2, fontVariant: ['tabular-nums'] },
});
