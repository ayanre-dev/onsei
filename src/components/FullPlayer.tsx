// The full player's contents (D76, D77, D80): down arrow and tracks button on top, room for the
// cover (drawn by the panel, because it travels from the mini player), then save / title / "…",
// the scrubber and one row of controls.

import { ActivityIndicator, type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import TrackPlayer, { State, usePlaybackState } from 'react-native-track-player';
import { tap } from '../haptics';
import { useT } from '../i18n';
import { cancelLoad, playItem } from '../player/loadItem';
import { currentChapterIndex, jump, nextChapter, previousChapter } from '../player/seek';
import { useSleep } from '../player/sleep';
import { usePlayer } from '../player/state';
import { resumePlayback } from '../player/streamGuard';
import { useStore } from '../store/createStore';
import { hostLabel, library } from '../store/library';
import { c, pad, type } from '../theme';
import type { Item } from '../types';
import { ErrorBanner } from './ErrorBanner';
import { showFullTitle } from './FullTitle';
import { Icon, type IconName } from './Icon';
import { sleepLabel } from './PlayerMenu';
import { Scrubber } from './Scrubber';
import { usePressScale } from './usePressScale';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function FullPlayer({
  item,
  onCoverBox,
  onClose,
  onTracks,
  onMenu,
  onSave,
}: {
  item: Item;
  onCoverBox: (e: LayoutChangeEvent) => void;
  onClose: () => void;
  onTracks: () => void;
  onMenu: () => void;
  onSave: () => void;
}) {
  const p = usePlayer((s) => s);
  const inPlaylist = useStore(library, (s) => s.playlists.some((l) => l.itemIds.includes(item.id)));
  const playing = usePlaybackState().state === State.Playing;
  const sleep = sleepLabel(useSleep());
  const insets = useSafeAreaInsets();
  const t = useT();
  const press = usePressScale(0.9);

  const chapters = p.chapters;
  const several = chapters.length > 1;
  const track = currentChapterIndex(chapters, p.position);
  const toggle = () => {
    tap();
    if (p.error) return void playItem(item.id);
    if (playing) void TrackPlayer.pause();
    else void resumePlayback();
  };

  return (
    <View style={[s.screen, { paddingTop: insets.top, paddingBottom: insets.bottom + 8 }]}>
      <View style={s.top}>
        <Btn icon="down" size={20} label={t('close')} onPress={onClose} />
        <View style={s.handle} />
        {several ? <Btn icon="tracks" size={20} label={t('player.tracks')} onPress={onTracks} /> : <View style={s.btn} />}
      </View>

      <View style={s.coverBox} onLayout={onCoverBox} />

      <View style={s.names}>
        <Btn icon={inPlaylist ? 'saved' : 'save'} size={22} label={t('pl.saveTo')} onPress={onSave} />
        <View style={s.nameText}>
          <Text style={s.title} numberOfLines={2} onLongPress={() => showFullTitle(item.title)}>
            {item.title}
          </Text>
          <Text style={s.artist} numberOfLines={1}>
            {item.artist ?? hostLabel(item.url)}
          </Text>
          {several ? (
            // Fades over when the track changes.
            <Animated.View key={`${item.id}:${track}`} entering={FadeIn.duration(350)}>
              <Text style={s.track} numberOfLines={1} onPress={onTracks}>
                {`${track + 1}/${chapters.length} · ${chapters[track].title}`}
              </Text>
            </Animated.View>
          ) : null}
        </View>
        <Btn icon="more" size={22} label={t('player.more')} onPress={onMenu} />
      </View>

      {p.error || p.waitingUntil ? (
        <View style={{ marginBottom: 12 }}>
          <ErrorBanner error={p.error} waitingUntil={p.waitingUntil} onRetry={() => playItem(item.id)} onCancel={cancelLoad} />
        </View>
      ) : null}

      <Scrubber key={item.id} position={p.position} duration={p.duration} buffered={p.buffered} marks={several ? chapters.map((ch) => ch.start) : undefined} />

      <View style={s.controls}>
        <Btn icon="previous" size={26} label={t('mini.previous')} onPress={previousChapter} />
        <Btn icon="back15" size={28} label="-15" onPress={() => jump(-15)} />
        <AnimatedPressable
          style={[s.play, press.style]}
          {...press.touch}
          onPress={toggle}
          disabled={p.loading}
          accessibilityLabel={playing ? t('mini.pause') : t('mini.play')}
        >
          {p.loading ? <ActivityIndicator color={c.bg} /> : <Icon name={playing ? 'pause' : 'play'} size={30} color={c.bg} />}
        </AnimatedPressable>
        <Btn icon="forward30" size={28} label="+30" onPress={() => jump(30)} />
        <Btn icon="next" size={26} label={t('mini.next')} onPress={nextChapter} />
      </View>

      {/* Always the same height, so setting a timer doesn't move the controls. */}
      <Pressable style={s.sleep} onPress={onMenu} disabled={!sleep}>
        {sleep ? (
          <>
            <Icon name="sleepOn" size={13} color={c.muted} />
            <Text style={[type.sub, { fontVariant: ['tabular-nums'] }]}>{sleep}</Text>
          </>
        ) : null}
      </Pressable>
    </View>
  );
}

function Btn({ icon, size, label, onPress }: { icon: IconName; size: number; label: string; onPress: () => void }) {
  const press = usePressScale(0.85);
  return (
    <AnimatedPressable onPress={onPress} {...press.touch} hitSlop={10} style={[s.btn, press.style]} accessibilityLabel={label}>
      <Icon name={icon} size={size} />
    </AnimatedPressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: pad },
  top: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  handle: { width: 36, height: 5, borderRadius: 3, backgroundColor: c.border },
  coverBox: { flex: 1, minHeight: 100 },
  names: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 18 },
  nameText: { flex: 1, alignItems: 'center' },
  title: { ...type.title, lineHeight: 27, textAlign: 'center' },
  artist: { color: c.muted, fontSize: 15, marginTop: 6, textAlign: 'center' },
  track: { ...type.sub, marginTop: 6, textAlign: 'center', fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, paddingHorizontal: 4 },
  btn: { minWidth: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  play: { width: 72, height: 72, borderRadius: 36, backgroundColor: c.text, alignItems: 'center', justifyContent: 'center' },
  sleep: { height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 },
});
