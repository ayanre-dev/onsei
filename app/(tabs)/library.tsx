// Library (D61): playlists as a 2-column grid, the same size as Browse's works. Each cover is the
// most recently added work (through the censor); empty lists show their first letter.
// "Listen later" is always first, then "Recently played" (once something was played), then the
// person's own playlists. Playlists are created, renamed and deleted only here. No requests.

import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { cardStyles } from '../../src/components/Listing';
import { playlistName } from '../../src/components/PlaylistSheet';
import { Thumb } from '../../src/components/Thumb';
import { TASTE_ID, useTastePicks } from '../../src/components/useTastePicks';
import { TASTE_MIN } from '../../src/store/tasteMath';
import { useStore } from '../../src/store/createStore';
import { addPlaylist, library, removePlaylist, renamePlaylistById } from '../../src/store/library';
import { type Playlist, RECENT_ID, coverOf } from '../../src/store/playlists';
import type { Item } from '../../src/types';
import { c, pad, radius } from '../../src/theme';
import { getLang, useT } from '../../src/i18n';
import { press } from '../../src/haptics';
import { stats } from '../../src/store/stats';
import { fmtDuration, summary } from '../../src/store/statsMath';

interface Tile {
  id: string;
  name: string;
  count: number;
  cover?: Pick<Item, 'thumb'>;
  /** The person's own playlist (can be renamed / deleted). */
  own?: Playlist;
}

/** This week's and today's listening time; tap for the full stats (D70). */
function StatsStrip() {
  // Primitive selections (a new object each time would re-render forever); read with the current day.
  const week = useStore(stats, (st) => summary(st, Date.now()).week);
  const today = useStore(stats, (st) => summary(st, Date.now()).today);
  const all = useStore(stats, (st) => summary(st, Date.now()).all);
  const t = useT();
  const sum = { week, today, all };
  const dur = (sec: number) => fmtDuration(sec, getLang());
  return (
    <Pressable style={({ pressed }) => [s.statsStrip, pressed && { backgroundColor: c.raised }]} onPress={() => router.push('/stats')}>
      <View style={{ flex: 1 }}>
        <Text style={s.statsTitle}>{t('stats.title')}</Text>
        <Text style={s.statsLine} numberOfLines={1}>
          {sum.all > 0 ? t('stats.strip', { week: dur(sum.week), today: dur(sum.today) }) : t('stats.stripEmpty')}
        </Text>
      </View>
      <Text style={s.statsLine}>›</Text>
    </Pressable>
  );
}

export default function Library() {
  const items = useStore(library, (s) => s.items);
  const playlists = useStore(library, (s) => s.playlists);
  const recent = useStore(library, (s) => s.recent);
  const picks = useTastePicks();
  const t = useT();

  const tiles: Tile[] = [];
  for (const p of playlists) {
    tiles.push({ id: p.id, name: playlistName(p, t), count: p.itemIds.length, cover: coverOf(p.itemIds, items), ...(p.system ? {} : { own: p }) });
    if (p.system === 'later') {
      if (recent.length) tiles.push({ id: RECENT_ID, name: t('pl.recent'), count: recent.length, cover: coverOf(recent, items) });
      // Shown once it has enough to be useful (D64). Automatic: no rename, delete or menu.
      if (picks.length >= TASTE_MIN) {
        const cover = picks.find((x) => x.thumb);
        tiles.push({ id: TASTE_ID, name: t('taste.name'), count: picks.length, ...(cover ? { cover: { thumb: cover.thumb } } : {}) });
      }
    }
  }

  const create = () =>
    Alert.prompt(
      t('pl.newTitle'),
      undefined,
      [
        { text: t('cancel'), style: 'cancel' },
        { text: t('pl.create'), onPress: (name?: string) => addPlaylist(name ?? '') },
      ],
      'plain-text',
      '',
      'default',
    );

  const options = (p: Playlist) =>
    Alert.alert(p.name, undefined, [
      {
        text: t('pl.rename'),
        onPress: () =>
          Alert.prompt(
            t('pl.rename'),
            undefined,
            [
              { text: t('cancel'), style: 'cancel' },
              { text: t('done'), onPress: (name?: string) => renamePlaylistById(p.id, name ?? '') },
            ],
            'plain-text',
            p.name,
          ),
      },
      {
        text: t('pl.delete'),
        style: 'destructive',
        onPress: () =>
          Alert.alert(t('pl.deleteAsk', { name: p.name }), t('pl.deleteBody'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('pl.deleteOk'), style: 'destructive', onPress: () => removePlaylist(p.id) },
          ]),
      },
      { text: t('cancel'), style: 'cancel' },
    ]);

  return (
    <View style={s.screen}>
      <FlashList
        data={tiles}
        numColumns={2}
        keyExtractor={(tile) => tile.id}
        contentContainerStyle={{ paddingHorizontal: pad - 6, paddingBottom: 40 }}
        ListHeaderComponent={
          <>
            <StatsStrip />
            <Pressable style={({ pressed }) => [s.newBtn, pressed && { backgroundColor: c.raised }]} onPress={create}>
              <Text style={s.newText}>{t('pl.new')}</Text>
            </Pressable>
          </>
        }
        renderItem={({ item: tile }) => {
          const open = () => router.push({ pathname: '/playlist', params: { id: tile.id } });
          const own = tile.own;
          const menu = own ? () => options(own) : undefined;
          return (
            <Pressable
              style={cardStyles.cell}
              onPress={open}
              onLongPress={
                menu &&
                (() => {
                  press();
                  menu();
                })
              }
            >
              {/* Long-press on the cover peeks at it (censor); long-press on the name opens the menu. */}
              <Thumb uri={tile.cover?.thumb} title={tile.name} style={cardStyles.thumb} onPress={open} />
              <View style={s.labelRow}>
                <View style={{ flex: 1 }}>
                  <Text style={cardStyles.cellTitle} numberOfLines={2}>
                    {tile.name}
                  </Text>
                  <Text style={s.count}>{t('pl.count', { n: tile.count })}</Text>
                </View>
                {menu ? (
                  <Pressable onPress={menu} hitSlop={10} accessibilityLabel={t('pl.options')}>
                    <Text style={s.more}>⋯</Text>
                  </Pressable>
                ) : null}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 6,
    marginTop: 12,
    padding: 14,
    backgroundColor: c.surface,
    borderRadius: radius,
  },
  statsTitle: { color: c.text, fontSize: 15, fontWeight: '600' },
  statsLine: { color: c.muted, fontSize: 13, marginTop: 2 },
  newBtn: {
    margin: 6,
    marginTop: 12,
    marginBottom: 8,
    paddingVertical: 12,
    borderRadius: radius,
    backgroundColor: c.surface,
    borderColor: c.border,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  newText: { color: c.text, fontSize: 15, fontWeight: '600' },
  labelRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  count: { color: c.muted, fontSize: 12, marginTop: 2 },
  more: { color: c.muted, fontSize: 20, lineHeight: 22, marginTop: 4, paddingHorizontal: 2 },
});
