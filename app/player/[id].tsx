// The full player (D76, D77): slides up from the bottom. Cover, then save / title / "…", the
// scrubber and one row of controls. The track list (top right) and "…" open as sheets.

import { Stack, router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import TrackPlayer, { State, usePlaybackState } from 'react-native-track-player';
import { ChapterList } from '../../src/components/ChapterList';
import { ErrorBanner } from '../../src/components/ErrorBanner';
import { Icon, type IconName } from '../../src/components/Icon';
import { PlaylistSheet } from '../../src/components/PlaylistSheet';
import { Scrubber } from '../../src/components/Scrubber';
import { PlayerMenu, sleepLabel } from '../../src/components/PlayerMenu';
import { useSleep } from '../../src/player/sleep';
import { isCatalogPage } from '../../src/store/catalog';
import { THUMB_ASPECT, Thumb, clampAspect } from '../../src/components/Thumb';
import { FullTitleHost, showFullTitle } from '../../src/components/FullTitle';
import { tap } from '../../src/haptics';
import { cancelLoad, playItem } from '../../src/player/loadItem';
import { resumePlayback } from '../../src/player/streamGuard';
import { currentChapterIndex, jump, nextChapter, previousChapter } from '../../src/player/seek';
import { usePlayer } from '../../src/player/state';
import { getItem, hostLabel, library } from '../../src/store/library';
import { useStore } from '../../src/store/createStore';
import { c, pad, radius, sheet, type } from '../../src/theme';
import { useT } from '../../src/i18n';

/** Everything on the screen except the cover, so the cover takes what is left. */
const REST_HEIGHT = 420;
const BANNER_HEIGHT = 110;

/** Down arrow. Opened straight from a link there is nothing to go back to: Home. */
const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function PlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useStore(library, (s) => s.items.find((i) => i.id === id));
  const inPlaylist = useStore(library, (s) => s.playlists.some((p) => id != null && p.itemIds.includes(id)));
  const p = usePlayer((s) => s);
  const playback = usePlaybackState();
  const isCurrent = p.itemId === id;
  const playing = isCurrent && playback.state === State.Playing;
  const t = useT();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [aspect, setAspect] = useState(THUMB_ASPECT);
  const [tracksOpen, setTracksOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const sleep = sleepLabel(useSleep());

  // Opening the screen loads the item once. It never reloads on its own.
  useEffect(() => {
    if (id && getItem(id) && !isCurrent) void playItem(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const several = (isCurrent && p.chapters.length ? p.chapters : (item?.chapters ?? [])).length > 1;
  // Kept between renders: the position moves every second, and the header must not be rebuilt with it.
  const header = useMemo(
    () => ({
      title: t('player.title'),
      headerLeft: () => <Btn icon="down" size={20} label={t('close')} onPress={close} />,
      headerRight: several ? () => <Btn icon="tracks" size={20} label={t('player.tracks')} onPress={() => setTracksOpen(true)} /> : undefined,
    }),
    [t, several],
  );

  // A link to a work that is no longer in the library: still closable.
  if (!item) {
    return (
      <View style={s.screen}>
        <Stack.Screen options={header} />
        <Text style={s.missing}>{t('player.missing')}</Text>
      </View>
    );
  }

  /** The work's page: back to it if the player was opened from it, so pages don't pile up. */
  const openWork = () => {
    const routes = navigation.getState()?.routes ?? [];
    const below = routes[routes.length - 2];
    if (below?.name === 'item' && (below.params as { url?: string } | undefined)?.url === item.url) return close();
    router.push({ pathname: '/item', params: { url: item.url } });
  };

  const toggle = () => {
    tap();
    if (!isCurrent || p.error) return void playItem(item.id);
    if (playing) void TrackPlayer.pause();
    else void resumePlayback();
  };

  const chapters = isCurrent && p.chapters.length ? p.chapters : (item.chapters ?? []);
  const position = isCurrent ? p.position : 0;
  const duration = isCurrent && p.duration > 0 ? p.duration : item.duration;
  const track = currentChapterIndex(chapters, position);
  const banner = isCurrent && (p.error || p.waitingUntil);

  // As wide as the screen allows, smaller on short phones: the controls always fit.
  const room = Math.max(120, height - insets.top - insets.bottom - REST_HEIGHT - (banner ? BANNER_HEIGHT : 0));
  const coverW = Math.min(width - pad * 2, room * aspect);

  return (
    <View style={[s.screen, { paddingBottom: insets.bottom + 8 }]}>
      <Stack.Screen options={header} />

      <View style={s.coverBox}>
        <Thumb
          uri={item.thumb}
          title={item.title}
          style={{ width: coverW, aspectRatio: aspect, borderRadius: radius + 6 }}
          onAspect={(a) => setAspect(clampAspect(a))}
        />
      </View>

      <View style={s.names}>
        <Btn icon={inPlaylist ? 'saved' : 'save'} size={22} label={t('pl.saveTo')} onPress={() => setSaveOpen(true)} />
        <View style={s.nameText}>
          <Text style={s.title} numberOfLines={2} onLongPress={() => showFullTitle(item.title)}>
            {item.title}
          </Text>
          <Text style={s.artist} numberOfLines={1}>
            {item.artist ?? hostLabel(item.url)}
          </Text>
          {several ? (
            <Text style={s.track} numberOfLines={1} onPress={() => setTracksOpen(true)}>
              {track + 1}/{chapters.length} · {chapters[track].title}
            </Text>
          ) : null}
        </View>
        <Btn icon="more" size={22} label={t('player.more')} onPress={() => setMenuOpen(true)} />
      </View>

      {banner ? (
        <View style={{ marginBottom: 12 }}>
          <ErrorBanner error={p.error} waitingUntil={p.waitingUntil} onRetry={() => playItem(item.id)} onCancel={cancelLoad} />
        </View>
      ) : null}

      <Scrubber
        position={position}
        duration={isCurrent ? p.duration : 0}
        buffered={isCurrent ? p.buffered : 0}
        marks={several ? chapters.map((ch) => ch.start) : undefined}
      />

      <View style={s.controls}>
        <Btn icon="previous" size={26} label={t('mini.previous')} onPress={previousChapter} disabled={!isCurrent} />
        <Btn icon="back15" size={28} label="-15" onPress={() => jump(-15)} disabled={!isCurrent} />
        <Pressable
          style={({ pressed }) => [s.play, pressed && { opacity: 0.8 }]}
          onPress={toggle}
          disabled={isCurrent && p.loading}
          accessibilityLabel={playing ? t('mini.pause') : t('mini.play')}
        >
          {isCurrent && p.loading ? <ActivityIndicator color={c.bg} /> : <Icon name={playing ? 'pause' : 'play'} size={30} color={c.bg} />}
        </Pressable>
        <Btn icon="forward30" size={28} label="+30" onPress={() => jump(30)} disabled={!isCurrent} />
        <Btn icon="next" size={26} label={t('mini.next')} onPress={nextChapter} disabled={!isCurrent} />
      </View>

      {/* Always the same height, so setting a timer doesn't move the controls. */}
      <Pressable style={s.sleep} onPress={() => setMenuOpen(true)} disabled={!sleep}>
        {sleep ? (
          <>
            <Icon name="sleepOn" size={13} color={c.muted} />
            <Text style={[type.sub, { fontVariant: ['tabular-nums'] }]}>{sleep}</Text>
          </>
        ) : null}
      </Pressable>

      <PlayerMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        hasChapters={isCurrent && several}
        canSleep={isCurrent && !p.error}
        onOpenWork={isCatalogPage(item.url) ? openWork : undefined}
      />
      <PlaylistSheet itemId={saveOpen ? item.id : null} onClose={() => setSaveOpen(false)} />
      <Modal visible={tracksOpen} transparent animationType="slide" onRequestClose={() => setTracksOpen(false)}>
        <Pressable style={sheet.backdrop} onPress={() => setTracksOpen(false)} accessibilityLabel={t('close')} />
        <View style={[sheet.panel, { height: height * 0.65, paddingBottom: insets.bottom }]}>
          <View style={s.sheetHead}>
            <Text style={type.section}>{t('player.tracks')}</Text>
            <Pressable onPress={() => setTracksOpen(false)} hitSlop={12}>
              <Text style={s.done}>{t('done')}</Text>
            </Pressable>
          </View>
          <FullTitleHost />
          <View style={{ flex: 1 }}>
            <ChapterList chapters={chapters} position={position} duration={duration} disabled={!isCurrent} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Btn({ icon, size, label, onPress, disabled }: { icon: IconName; size: number; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={10}
      style={({ pressed }) => [s.btn, { opacity: disabled ? 0.3 : pressed ? 0.6 : 1 }]}
      accessibilityLabel={label}
    >
      <Icon name={icon} size={size} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: pad },
  missing: { ...type.body, color: c.muted, textAlign: 'center', marginTop: 48 },
  coverBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  names: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 20 },
  nameText: { flex: 1, alignItems: 'center' },
  title: { ...type.title, lineHeight: 27, textAlign: 'center' },
  artist: { color: c.muted, fontSize: 15, marginTop: 6, textAlign: 'center' },
  track: { ...type.sub, marginTop: 6, textAlign: 'center', fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, paddingHorizontal: 4 },
  btn: { minWidth: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  play: { width: 72, height: 72, borderRadius: 36, backgroundColor: c.text, alignItems: 'center', justifyContent: 'center' },
  sleep: { height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: pad, paddingTop: 18, paddingBottom: 10 },
  done: { color: c.accent, fontSize: 15, fontWeight: '600' },
});
