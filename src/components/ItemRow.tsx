// One work in a playlist / Recently played: thumbnail (through the censor), title, chapters,
// progress and host. Tap opens it; long-press asks to remove it from the list being shown.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { listenProgress } from '../player/sleepMath';
import { isCatalogPage } from '../store/catalog';
import { hostLabel } from '../store/library';
import type { Item } from '../types';
import { c, pad } from '../theme';
import { useT } from '../i18n';
import { Thumb } from './Thumb';
import { press } from '../haptics';
import { openPlayer } from './panelStore';
import { type Opens, WorkLink, ZoomFrom } from './WorkLink';

interface Props {
  item: Item;
  position?: number;
  onLongPress?: () => void;
}

/** Site items open their page (description, tracks, comments, Play); direct links have only the player. */
export function ItemRow(props: Props) {
  const { item } = props;
  if (!isCatalogPage(item.url)) return <Row {...props} onPress={() => openPlayer(item.id)} />;
  return (
    <WorkLink url={item.url} title={item.title} thumb={item.thumb}>
      <Row {...props} zoom />
    </WorkLink>
  );
}

function Row({ item, position, onLongPress, onPress, zoom }: Props & Opens & { zoom?: boolean }) {
  const t = useT();
  const progress = listenProgress(position, item.duration, item.chapters?.map((ch) => ch.start));
  const cover = <Thumb uri={item.thumb} title={item.title} style={s.cover} onPress={onPress} />;
  return (
    <Pressable
      style={({ pressed }) => [s.row, pressed && { backgroundColor: c.surface }]}
      onPress={onPress}
      onLongPress={
        onLongPress &&
        (() => {
          press();
          onLongPress();
        })
      }
    >
      {zoom ? <ZoomFrom style={s.thumb}>{cover}</ZoomFrom> : <View style={s.thumb}>{cover}</View>}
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
    gap: 14,
    paddingHorizontal: pad,
    paddingVertical: 8,
  },
  thumb: { width: 96, height: 72, borderRadius: 10, overflow: 'hidden' },
  cover: { width: '100%', height: '100%', borderRadius: 10 },
  title: { color: c.text, fontSize: 15, lineHeight: 20, fontWeight: '500' },
  meta: { color: c.muted, fontSize: 12, marginTop: 4 },
  track: { height: 3, borderRadius: 2, backgroundColor: c.border, marginTop: 8, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: c.accent },
});
