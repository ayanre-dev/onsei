// Now-playing bar above the tabs: thumbnail (through the censor), title, play/pause, progress.
// Tap opens the full player. Pause/play only talk to the already-loaded track; a failed or
// unloaded item is reopened through the player screen, never retried from here.
// Swipe left = next track, right = previous (like music apps: >3 s in goes to the track's start),
// only for works with several tracks, through guardedSeek like every other seek (D71).

import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Animated, PanResponder, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import TrackPlayer, { State, usePlaybackState } from 'react-native-track-player';
import { player, usePlayer } from '../player/state';
import { resumePlayback } from '../player/streamGuard';
import { currentChapterIndex, nextChapter, previousChapter } from '../player/seek';
import { press, tap } from '../haptics';
import { useStore } from '../store/createStore';
import { library } from '../store/library';
import { c, pad } from '../theme';
import { sleepLabel } from './SleepButton';
import { useSleep } from '../player/sleep';
import { Thumb } from './Thumb';
import { showFullTitle } from './FullTitle';
import { useT } from '../i18n';

export const MINI_PLAYER_HEIGHT = 60;
/** How far (px) a swipe must go to skip. */
const SWIPE_SKIP = 60;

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
  const chapters = usePlayer((s) => s.chapters);
  const [dx] = useState(() => new Animated.Value(0));
  const pan = useMemo(() => {
    const back = () => Animated.spring(dx, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
    // Read at gesture time: several tracks, loaded, not failed.
    const canSwipe = () => {
      const st = player.get();
      return st.chapters.length > 1 && !st.loading && st.error == null;
    };
    const horizontal = (g: { dx: number; dy: number }) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5 && canSwipe();
    return PanResponder.create({
      // Capture: take over from the tap / long-press only once the finger clearly moves sideways.
      onMoveShouldSetPanResponderCapture: (_e, g) => horizontal(g),
      onMoveShouldSetPanResponder: (_e, g) => horizontal(g),
      onPanResponderMove: (_e, g) => dx.setValue(Math.max(-90, Math.min(90, g.dx * 0.6))),
      onPanResponderRelease: (_e, g) => {
        if (g.dx <= -SWIPE_SKIP) {
          press();
          nextChapter();
        } else if (g.dx >= SWIPE_SKIP) {
          press();
          previousChapter();
        }
        back();
      },
      onPanResponderTerminate: back,
    });
  }, [dx]);

  if (!itemId || !item) return null;

  const playing = playback.state === State.Playing;
  const buffering = loading || playback.state === State.Buffering || playback.state === State.Loading;
  const open = () => router.push(`/player/${item.id}`);
  const toggle = () => {
    if (hasError) return open();
    tap();
    if (playing) void TrackPlayer.pause();
    else void resumePlayback();
  };
  const progress = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;
  const bufProgress = duration > 0 ? Math.min(1, Math.max(0, buffered / duration)) : 0;

  return (
    <View style={[s.bar, style]} {...pan.panHandlers}>
      <View style={[s.buffer, { width: `${bufProgress * 100}%` }]} />
      <View style={[s.progress, { width: `${progress * 100}%` }]} />
      <Animated.View style={[s.slide, { transform: [{ translateX: dx }] }]}>
      <Pressable style={s.main} onPress={open} onLongPress={() => showFullTitle(item.title)} accessibilityLabel={t('mini.now', { title: item.title })}>
        <Thumb uri={item.thumb} title={item.title} style={s.thumb} onPress={open} />
        <View style={{ flex: 1 }}>
          <Text style={s.title} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={s.sub} numberOfLines={1}>
            {chapters.length > 1 && !hasError
              ? `${t('mini.track', { i: currentChapterIndex(chapters, position) + 1, n: chapters.length })} · `
              : ''}
            {hasError ? t('mini.stopped') : buffering ? t('loading') : playing ? t('mini.playing') : t('mini.paused')}
            {!hasError && sleep ? ` · ${sleep}` : ''}
          </Text>
        </View>
      </Pressable>
      </Animated.View>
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
  slide: { flex: 1, height: '100%' },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: pad, height: '100%' },
  thumb: { width: 56, height: 42, borderRadius: 6 },
  title: { color: c.text, fontSize: 14, fontWeight: '600' },
  sub: { color: c.muted, fontSize: 12, marginTop: 2 },
  button: { minWidth: 56, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderColor: c.border, borderWidth: 1, marginLeft: 8 },
  buttonText: { color: c.text, fontSize: 13, fontWeight: '600' },
});
