// The one player in the app (D80): a glass bar that grows into the full player and back, following
// the finger. Mounted once in the root layout, above every screen, so there can never be two.
//   Mini: tap or swipe up opens · sideways skips a track (D71).
//   Full: swipe down closes (anywhere but the scrubber) · swipe up brings the tracks.
//   Tracks: swipe down closes them (the list scrolls first) · tap outside closes them.
// One cover travels between the two sizes. Nothing here makes a request.

import { router, useGlobalSearchParams, usePathname, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { State, usePlaybackState } from 'react-native-track-player';
import { scheduleOnRN } from 'react-native-worklets';
import { press } from '../haptics';
import { useT } from '../i18n';
import { nextChapter, previousChapter } from '../player/seek';
import { player, usePlayer } from '../player/state';
import { isCatalogPage } from '../store/catalog';
import { useStore } from '../store/createStore';
import { library } from '../store/library';
import { c, pad, sheet, type } from '../theme';
import type { Item } from '../types';
import { ChapterList } from './ChapterList';
import { BAR_SIDE, MINI_HEIGHT, miniBottom } from './dock';
import { FullPlayer } from './FullPlayer';
import { Glass } from './Glass';
import { MiniPlayer } from './MiniPlayer';
import { clamp01, drag, mix, settle } from './panelMath';
import { PlayerMenu } from './PlayerMenu';
import { playerPanel, usePanelOpen } from './panelStore';
import { PlaylistSheet } from './PlaylistSheet';
import { THUMB_ASPECT, Thumb, clampAspect } from './Thumb';

const SPRING = { mass: 1, damping: 32, stiffness: 280, overshootClamping: true } as const;
const MINI_COVER = 44;
const MINI_COVER_X = 12;
const HEAD = 60;
/** How far (px) a sideways swipe must go to skip. */
const SWIPE_SKIP = 60;

export function PlayerPanel() {
  const itemId = usePlayer((s) => s.itemId);
  const item = useStore(library, (s) => s.items.find((i) => i.id === itemId));
  return item ? <Panel item={item} /> : null;
}

function skip(forward: boolean) {
  const p = player.get();
  if (p.chapters.length < 2 || p.loading || p.error) return;
  press();
  if (forward) nextChapter();
  else previousChapter();
}

function Panel({ item }: { item: Item }) {
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const t = useT();
  const inTabs = useSegments()[0] === '(tabs)';
  const pathname = usePathname();
  const pageUrl = useGlobalSearchParams<{ url?: string }>().url;
  const several = usePlayer((s) => s.chapters.length > 1);
  const playing = usePlaybackState().state === State.Playing;
  const open = usePanelOpen();
  const [tracksOpen, setTracksOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);

  const miniTop = H - miniBottom(insets.bottom, inTabs) - MINI_HEIGHT;
  const tracksH = Math.round(H * 0.72);

  /** 0 = mini, 1 = full; 0 = tracks hidden, 1 = shown. */
  const at = useSharedValue(0);
  const tracks = useSharedValue(0);
  /** The bar rises from below the first time something plays. */
  const shown = useSharedValue(0);
  const top = useSharedValue(miniTop);
  const dx = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const from = useSharedValue({ player: 0, tracks: 0 });
  /** Finger travel spent on scrolling the track list before it reached its top. */
  const spent = useSharedValue(0);
  const onHead = useSharedValue(true);
  const dragging = useSharedValue(false);

  useEffect(() => {
    shown.set(withSpring(1, SPRING));
  }, [shown]);
  useEffect(() => {
    at.set(withSpring(open ? 1 : 0, SPRING));
    if (!open) tracks.set(withTiming(0, { duration: 200 }));
  }, [open, at, tracks]);
  useEffect(() => {
    tracks.set(withSpring(tracksOpen && several ? 1 : 0, SPRING));
  }, [tracksOpen, several, tracks]);
  // From a tab to a pushed screen (no tab bar) and back.
  useEffect(() => {
    top.set(withTiming(miniTop, { duration: 260 }));
  }, [miniTop, top]);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) setTracksOpen(false);
  }

  const setOpen = (v: boolean) => playerPanel.set(v);

  // ---- Gestures ----
  const list = Gesture.Native();
  const vertical = Gesture.Pan()
    .withTestId('player-swipe')
    .activeOffsetY([-10, 10])
    .failOffsetX([-18, 18])
    .simultaneousWithExternalGesture(list)
    .onStart((e) => {
      dragging.set(true);
      from.set({ player: at.get(), tracks: tracks.get() });
      spent.set(0);
      onHead.set(e.y < H - tracksH + HEAD);
    })
    .onUpdate((e) => {
      const start = from.get();
      // A scrolled track list scrolls first; the sheet follows only from the list's top.
      if (start.tracks > 0.5 && !onHead.get() && scrollY.get() > 0) {
        spent.set(e.translationY);
        return;
      }
      const next = drag(start, e.translationY - spent.get(), { player: top.get(), tracks: tracksH }, several);
      at.set(next.player);
      tracks.set(next.tracks);
    })
    .onEnd((e, success) => {
      if (!success) return;
      const start = from.get();
      if (start.tracks > 0.5 || tracks.get() > 0) {
        const scrolling = start.tracks > 0.5 && !onHead.get() && scrollY.get() > 0;
        const to = scrolling ? 1 : settle(start.tracks > 0.5, tracks.get(), tracks.get() === 1 ? 0 : e.velocityY);
        tracks.set(withSpring(to, SPRING));
        at.set(withSpring(1, SPRING));
        scheduleOnRN(setTracksOpen, to === 1);
        return;
      }
      const to = settle(start.player > 0.5, at.get(), at.get() === 1 ? 0 : e.velocityY);
      at.set(withSpring(to, SPRING));
      scheduleOnRN(setOpen, to === 1);
    })
    .onFinalize((_, success) => {
      if (dragging.get() && !success) {
        at.set(withSpring(open ? 1 : 0, SPRING));
        tracks.set(withSpring(open && tracksOpen && several ? 1 : 0, SPRING));
      }
      dragging.set(false);
    });
  const sideways = Gesture.Pan()
    .withTestId('player-skip')
    .enabled(!open && several)
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      dx.set(Math.max(-90, Math.min(90, e.translationX * 0.6)));
    })
    .onEnd((e, success) => {
      if (success && Math.abs(e.translationX) >= SWIPE_SKIP) scheduleOnRN(skip, e.translationX < 0);
    })
    .onFinalize(() => {
      dx.set(withSpring(0, SPRING));
    });
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });

  // ---- Cover: laid out at full size, scaled down into the bar ----
  const [aspect, setAspect] = useState(THUMB_ASPECT);
  const [box, setBox] = useState({ y: insets.top + 48, height: Math.max(120, H - insets.top - insets.bottom - 420) });
  const coverW = Math.min(W - pad * 2, box.height * aspect);
  const coverH = coverW / aspect;
  const miniScale = MINI_COVER / coverH;
  const miniW = MINI_COVER * aspect;
  const playScale = useSharedValue(1);
  useEffect(() => {
    playScale.set(withSpring(playing ? 1 : 0.88, { mass: 1, damping: 18, stiffness: 180 }));
  }, [playing, playScale]);

  // ---- Styles ----
  const panelStyle = useAnimatedStyle(() => {
    const v = at.get();
    const side = mix(BAR_SIDE, 0, v);
    return {
      top: mix(top.get() + (1 - shown.get()) * 160, 0, v),
      left: side,
      width: W - side * 2,
      height: mix(MINI_HEIGHT, H, v),
      borderRadius: interpolate(v, [0, 0.9, 1], [MINI_HEIGHT / 2, 40, insets.top > 24 ? 40 : 0]),
    };
  });
  const blackStyle = useAnimatedStyle(() => ({ opacity: interpolate(at.get(), [0, 0.2], [0, 1], 'clamp') }));
  const fullStyle = useAnimatedStyle(() => ({ opacity: interpolate(at.get(), [0.2, 0.6], [0, 1], 'clamp') }));
  const miniStyle = useAnimatedStyle(() => ({
    opacity: interpolate(at.get(), [0, 0.15], [1, 0], 'clamp'),
    transform: [{ translateX: dx.get() }],
  }));
  const coverStyle = useAnimatedStyle(() => {
    const v = at.get();
    const x = mix(MINI_COVER_X + miniW / 2, W / 2, v) + dx.get() * (1 - v);
    const y = mix(MINI_HEIGHT / 2, box.y + box.height / 2, v);
    const scale = mix(miniScale, playScale.get(), v);
    return {
      borderRadius: mix(9 / miniScale, 18, v),
      transform: [{ translateX: x - coverW / 2 }, { translateY: y - coverH / 2 }, { scale }],
    };
  });
  const dimStyle = useAnimatedStyle(() => ({ opacity: clamp01(tracks.get()) * 0.6 }));
  const tracksStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - tracks.get()) * (tracksH + 10) }] }));

  /** The work's page: the player shrinks, and the page opens unless it is the one behind it. */
  const openWork = () => {
    setOpen(false);
    if (pathname === '/item' && pageUrl === item.url) return;
    router.push({ pathname: '/item', params: { url: item.url, title: item.title, ...(item.thumb ? { thumb: item.thumb } : {}) } });
  };

  return (
    <>
      <GestureDetector gesture={Gesture.Race(vertical, sideways)}>
        <Animated.View style={[s.panel, panelStyle]} testID="player-panel" accessibilityViewIsModal={open}>
          <Glass radius={MINI_HEIGHT / 2} />
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }, blackStyle]} pointerEvents="none" />

          <Animated.View
            style={[s.layer, { width: W, height: H }, fullStyle]}
            pointerEvents={open ? 'auto' : 'none'}
            accessibilityElementsHidden={!open}
          >
            <FullPlayer
              item={item}
              onCoverBox={(e) => {
                const { y, height } = e.nativeEvent.layout;
                setBox((b) => (b.y === y && b.height === height ? b : { y, height }));
              }}
              onClose={() => setOpen(false)}
              onTracks={() => setTracksOpen(true)}
              onMenu={() => setMenuOpen(true)}
              onSave={() => setSaveOpen(true)}
            />
          </Animated.View>

          <Animated.View
            style={[s.layer, { width: W - BAR_SIDE * 2 }, miniStyle]}
            pointerEvents={open ? 'none' : 'auto'}
            accessibilityElementsHidden={open}
          >
            <MiniPlayer item={item} left={MINI_COVER_X + miniW + 12} onOpen={() => setOpen(true)} />
          </Animated.View>

          <Animated.View style={[s.cover, { width: coverW, height: coverH }, coverStyle]}>
            <Thumb
              uri={item.thumb}
              title={item.title}
              letterSize={coverH * 0.4}
              style={StyleSheet.absoluteFill}
              onPress={open ? undefined : () => setOpen(true)}
              onAspect={(a) => setAspect(clampAspect(a))}
            />
          </Animated.View>

          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, dimStyle]} pointerEvents={tracksOpen ? 'auto' : 'none'}>
            <Pressable style={{ flex: 1 }} onPress={() => setTracksOpen(false)} accessibilityLabel={t('close')} />
          </Animated.View>
          {several ? (
            <Animated.View
              style={[sheet.panel, s.tracks, { top: H - tracksH, width: W, height: tracksH }, tracksStyle]}
              pointerEvents={tracksOpen ? 'auto' : 'none'}
              accessibilityElementsHidden={!tracksOpen}
            >
              <View style={s.head}>
                <View style={[s.handle, { left: (W - 36) / 2 }]} />
                <Text style={type.section}>{t('player.tracks')}</Text>
                <Pressable onPress={() => setTracksOpen(false)} hitSlop={12}>
                  <Text style={s.done}>{t('done')}</Text>
                </Pressable>
              </View>
              <ChapterList gesture={list} onScroll={onScroll} bottom={insets.bottom + 16} />
            </Animated.View>
          ) : null}
        </Animated.View>
      </GestureDetector>

      <PlayerMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        onOpenWork={isCatalogPage(item.url) ? openWork : undefined}
      />
      <PlaylistSheet itemId={saveOpen ? item.id : null} onClose={() => setSaveOpen(false)} />
    </>
  );
}

const s = StyleSheet.create({
  panel: { position: 'absolute', overflow: 'hidden', borderCurve: 'continuous' },
  layer: { position: 'absolute', left: 0, top: 0 },
  cover: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
  tracks: { position: 'absolute', left: 0 },
  head: { height: HEAD, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: pad, paddingTop: 8 },
  handle: { position: 'absolute', top: 7, width: 36, height: 5, borderRadius: 3, backgroundColor: c.border },
  done: { color: c.accent, fontSize: 15, fontWeight: '600' },
});
