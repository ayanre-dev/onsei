// One work in a playlist / Recently played: thumbnail (through the censor), title, chapters,
// progress and host. Tap opens it; long-press asks to remove it from the list being shown.

import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { listenProgress } from '../player/sleepMath';
import { isCatalogPage } from '../store/catalog';
import { hostLabel } from '../store/library';
import type { Item } from '../types';
import { c, pad } from '../theme';
import { useT } from '../i18n';
import { Thumb } from './Thumb';
import { press } from '../haptics';

/** Site items open their item screen (description, chapters, comments, Play); direct links have only the player. */
export function openItem(item: Item): void {
  if (isCatalogPage(item.url)) router.push({ pathname: '/item', params: { url: item.url } });
  else router.push(`/player/${item.id}`);
}

export function ItemRow({ item, position, onLongPress }: { item: Item; position?: number; onLongPress?: () => void }) {
  const t = useT();
  const progress = listenProgress(position, item.duration, item.chapters?.map((ch) => ch.start));
  return (
    <Pressable
      style={({ pressed }) => [s.row, pressed && { backgroundColor: c.surface }]}
      onPress={() => openItem(item)}
      onLongPress={
        onLongPress &&
        (() => {
          press();
          onLongPress();
        })
      }
    >
      {item.thumb ? <Thumb uri={item.thumb} title={item.title} style={s.thumb} onPress={() => openItem(item)} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={[s.title, item.gone && { color: c.faint }]} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={s.meta} numberOfLines={1}>
          {item.gone
            ? t('lib.gone')
            : [
                item.chapters && item.chapters.length > 1 ? t('lib.chapters', { n: item.chapters.length }) : null,
                progress.label,
                hostLabel(item.url),
              ]
                .filter(Boolean)
                .join(' · ')}
        </Text>
        {progress.fraction > 0 ? (
          <View style={s.track}>
            <View style={[s.fill, { width: `${progress.fraction * 100}%` }]} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: pad,
    paddingVertical: 14,
    borderBottomColor: c.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thumb: { width: 72, height: 54, borderRadius: 6 },
  title: { color: c.text, fontSize: 16 },
  meta: { color: c.muted, fontSize: 12, marginTop: 4 },
  track: { height: 3, borderRadius: 2, backgroundColor: c.border, marginTop: 8, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: c.accent },
});
