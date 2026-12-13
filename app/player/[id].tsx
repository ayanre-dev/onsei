import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import TrackPlayer, { State, usePlaybackState } from 'react-native-track-player';
import { ChapterList } from '../../src/components/ChapterList';
import { ErrorBanner } from '../../src/components/ErrorBanner';
import { Scrubber } from '../../src/components/Scrubber';
import { SleepButton } from '../../src/components/SleepButton';
import { Thumb } from '../../src/components/Thumb';
import { showFullTitle } from '../../src/components/FullTitle';
import { tap } from '../../src/haptics';
import { cancelLoad, playItem } from '../../src/player/loadItem';
import { resumePlayback } from '../../src/player/streamGuard';
import { jump, nextChapter, previousChapter } from '../../src/player/seek';
import { usePlayer } from '../../src/player/state';
import { getItem, hostLabel, library } from '../../src/store/library';
import { useStore } from '../../src/store/createStore';
import { c, pad } from '../../src/theme';
import { useT } from '../../src/i18n';

export default function PlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useStore(library, (s) => s.items.find((i) => i.id === id));
  const p = usePlayer((s) => s);
  const playback = usePlaybackState();
  const isCurrent = p.itemId === id;
  const playing = isCurrent && playback.state === State.Playing;
  const t = useT();

  // Opening the screen loads the item once. It never reloads on its own.
  useEffect(() => {
    if (id && getItem(id) && !isCurrent) void playItem(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!item) return <View style={s.screen} />;

  const toggle = () => {
    tap();
    if (!isCurrent || p.error) return void playItem(item.id);
    if (playing) void TrackPlayer.pause();
    else void resumePlayback();
  };

  return (
    <View style={s.screen}>
      <View style={s.top}>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          {item.thumb ? <Thumb uri={item.thumb} title={item.title} style={s.thumb} /> : null}
          <View style={{ flex: 1 }}>
            <Text style={s.title} numberOfLines={3} onLongPress={() => showFullTitle(item.title)}>
              {item.title}
            </Text>
            <Text style={s.host}>{hostLabel(item.url)}</Text>
          </View>
        </View>

        {isCurrent && (p.error || p.waitingUntil) ? (
          <View style={{ marginTop: 12 }}>
            <ErrorBanner
              error={p.error}
              waitingUntil={p.waitingUntil}
              onRetry={() => playItem(item.id)}
              onCancel={cancelLoad}
            />
          </View>
        ) : null}

        <View style={{ marginTop: 24 }}>
          <Scrubber position={isCurrent ? p.position : 0} duration={isCurrent ? p.duration : 0} buffered={isCurrent ? p.buffered : 0} />
        </View>

        <View style={s.controls}>
          <Btn label="⏮" onPress={previousChapter} disabled={!isCurrent} />
          <Btn label="−15" onPress={() => jump(-15)} disabled={!isCurrent} />
          <Pressable style={s.play} onPress={toggle} disabled={isCurrent && p.loading}>
            {isCurrent && p.loading ? (
              <ActivityIndicator color={c.bg} />
            ) : (
              <Text style={s.playText}>{playing ? '❚❚' : '▶'}</Text>
            )}
          </Pressable>
          <Btn label="+30" onPress={() => jump(30)} disabled={!isCurrent} />
          <Btn label="⏭" onPress={nextChapter} disabled={!isCurrent} />
        </View>

        <SleepButton hasChapters={isCurrent && p.chapters.length > 1} disabled={!isCurrent || !!p.error} />
      </View>

      <Text style={s.section}>{t('item.chapters')}</Text>
      <View style={{ flex: 1 }}>
        <ChapterList
          chapters={isCurrent && p.chapters.length ? p.chapters : (item.chapters ?? [])}
          position={isCurrent ? p.position : 0}
        />
      </View>
    </View>
  );
}

function Btn({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} style={{ opacity: disabled ? 0.3 : 1 }}>
      <Text style={s.btn}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  top: { padding: pad },
  thumb: { width: 112, height: 84, borderRadius: 8 },
  title: { color: c.text, fontSize: 22, fontWeight: '600' },
  host: { color: c.muted, marginTop: 4 },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingHorizontal: 8,
  },
  btn: { color: c.text, fontSize: 18, fontVariant: ['tabular-nums'] },
  play: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: c.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: { color: c.bg, fontSize: 22 },
  section: {
    color: c.muted,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
    paddingHorizontal: pad,
    paddingBottom: 6,
    borderBottomColor: c.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
