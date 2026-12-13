// Now-playing bar above the tabs: thumbnail (through the censor), title, play/pause, progress.
// Tap opens the full player. Pause/play only talk to the already-loaded track; a failed or
// unloaded item is reopened through the player screen, never retried from here.

import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import TrackPlayer, { State, usePlaybackState } from 'react-native-track-player';
import { usePlayer } from '../player/state';
import { resumePlayback } from '../player/streamGuard';
import { useStore } from '../store/createStore';
import { library } from '../store/library';
import { c, pad } from '../theme';
import { sleepLabel } from './SleepButton';
import { useSleep } from '../player/sleep';
import { Thumb } from './Thumb';
import { showFullTitle } from './FullTitle';
import { useT } from '../i18n';

export const MINI_PLAYER_HEIGHT = 60;

export function MiniPlayer({ style }: { style?: StyleProp<ViewStyle> }) {
  const itemId = usePlayer((s) => s.itemId);
  const loading = usePlayer((s) => s.loading);
  const hasError = usePlayer((s) => s.error != null);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const buffered = usePlayer((s) => s.buffered);
  const item = useStore(library, (s) => s.items.find((i) => i.id === itemId));
  const playback = usePlaybackState();
  const t = useT();
  const sleep = sleepLabel(useSleep());

  if (!itemId || !item) return null;

  const playing = playback.state === State.Playing;
  const buffering = loading || playback.state === State.Buffering || playback.state === State.Loading;
  const open = () => router.push(`/player/${item.id}`);
  const toggle = () => {
    if (hasError) return open();
    if (playing) void TrackPlayer.pause();
    else void resumePlayback();
  };
  const progress = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;
  const bufProgress = duration > 0 ? Math.min(1, Math.max(0, buffered / duration)) : 0;

  return (
    <View style={[s.bar, style]}>
      <View style={[s.buffer, { width: `${bufProgress * 100}%` }]} />
      <View style={[s.progress, { width: `${progress * 100}%` }]} />
      <Pressable style={s.main} onPress={open} onLongPress={() => showFullTitle(item.title)} accessibilityLabel={t('mini.now', { title: item.title })}>
        <Thumb uri={item.thumb} title={item.title} style={s.thumb} onPress={open} />
        <View style={{ flex: 1 }}>
          <Text style={s.title} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={s.sub} numberOfLines={1}>
            {hasError ? t('mini.stopped') : buffering ? t('loading') : playing ? t('mini.playing') : t('mini.paused')}
            {!hasError && sleep ? ` · ${sleep}` : ''}
          </Text>
        </View>
      </Pressable>
      <Pressable style={s.button} onPress={toggle} hitSlop={8} accessibilityLabel={playing ? t('mini.pause') : t('mini.play')}>
        {buffering && !hasError ? (
          <ActivityIndicator color={c.muted} />
        ) : (
          <Text style={s.buttonText}>{playing ? t('mini.pause') : t('mini.play')}</Text>
        )}
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    height: MINI_PLAYER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surface,
    borderTopColor: c.border,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingRight: pad,
  },
  buffer: { position: 'absolute', left: 0, top: 0, height: 2, backgroundColor: c.faint },
  progress: { position: 'absolute', left: 0, top: 0, height: 2, backgroundColor: c.accent },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: pad, height: '100%' },
  thumb: { width: 56, height: 42, borderRadius: 6 },
  title: { color: c.text, fontSize: 14, fontWeight: '600' },
  sub: { color: c.muted, fontSize: 12, marginTop: 2 },
  button: { minWidth: 56, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderColor: c.border, borderWidth: 1, marginLeft: 8 },
  buttonText: { color: c.text, fontSize: 13, fontWeight: '600' },
});
