// The mini player's words and buttons (D67, D71, D80). The bar itself, the cover and the swipes
// belong to PlayerPanel: there is exactly one in the app. Pause/play only talk to the loaded
// track; a failed one opens the player, never retried from here.

import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import TrackPlayer, { State, usePlaybackState } from 'react-native-track-player';
import { tap } from '../haptics';
import { useT } from '../i18n';
import { currentChapterIndex, nextChapter } from '../player/seek';
import { useSleep } from '../player/sleep';
import { usePlayer } from '../player/state';
import { resumePlayback } from '../player/streamGuard';
import { c } from '../theme';
import type { Item } from '../types';
import { MINI_HEIGHT } from './dock';
import { showFullTitle } from './FullTitle';
import { Icon } from './Icon';
import { sleepLabel } from './PlayerMenu';

export function MiniPlayer({ item, left, onOpen }: { item: Item; /** Where the words start, after the cover. */ left: number; onOpen: () => void }) {
  const p = usePlayer((s) => s);
  const state = usePlaybackState().state;
  const t = useT();
  const sleep = sleepLabel(useSleep());
  const failed = p.error != null;
  const playing = state === State.Playing;
  const buffering = !failed && (p.loading || state === State.Buffering || state === State.Loading);
  const several = p.chapters.length > 1 && !failed;
  const part = (v: number) => `${p.duration > 0 ? Math.min(100, Math.max(0, (v / p.duration) * 100)) : 0}%` as const;

  const toggle = () => {
    if (failed) return onOpen();
    tap();
    if (playing) void TrackPlayer.pause();
    else void resumePlayback();
  };

  return (
    <View style={s.row}>
      <Pressable
        style={[s.main, { paddingLeft: left }]}
        onPress={onOpen}
        onLongPress={() => showFullTitle(item.title)}
        accessibilityLabel={t('mini.now', { title: item.title })}
      >
        <Text style={s.title} numberOfLines={1}>
          {item.title}
        </Text>
        <Text style={s.sub} numberOfLines={1}>
          {several ? `${t('mini.track', { i: currentChapterIndex(p.chapters, p.position) + 1, n: p.chapters.length })} · ` : ''}
          {failed ? t('mini.stopped') : buffering ? t('loading') : playing ? t('mini.playing') : t('mini.paused')}
          {!failed && sleep ? ` · ${sleep}` : ''}
        </Text>
      </Pressable>
      <Pressable style={s.button} onPress={toggle} hitSlop={6} accessibilityLabel={playing ? t('mini.pause') : t('mini.play')}>
        {buffering ? <ActivityIndicator color={c.text} /> : <Icon name={failed ? 'retry' : playing ? 'pause' : 'play'} size={21} />}
      </Pressable>
      {several ? (
        <Pressable
          style={s.button}
          onPress={() => {
            tap();
            nextChapter();
          }}
          disabled={p.loading}
          hitSlop={6}
          accessibilityLabel={t('mini.next')}
        >
          <Icon name="next" size={18} />
        </Pressable>
      ) : null}
      <View style={s.line} pointerEvents="none">
        <View style={[s.buffer, { width: part(p.buffered) }]} />
        <View style={[s.progress, { width: part(p.position) }]} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { height: MINI_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingRight: 14 },
  main: { flex: 1, height: '100%', justifyContent: 'center', paddingRight: 8 },
  title: { color: c.text, fontSize: 14, fontWeight: '600' },
  sub: { color: c.muted, fontSize: 12, marginTop: 2 },
  button: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  line: { position: 'absolute', left: 28, right: 28, bottom: 1, height: 2, borderRadius: 1, overflow: 'hidden' },
  buffer: { position: 'absolute', left: 0, top: 0, height: 2, backgroundColor: c.border },
  progress: { position: 'absolute', left: 0, top: 0, height: 2, backgroundColor: c.text },
});
