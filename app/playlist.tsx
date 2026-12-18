// One playlist, or Recently played (D61): its works, newest first, with progress. Long-press a
// work to remove it from this list (the work and its resume position stay). In a playlist, a
// direct audio link can be pasted and goes into it. No requests.

import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ItemRow } from '../src/components/ItemRow';
import { openPlayer } from '../src/components/panelStore';
import { type Opens, WorkLink, ZoomFrom } from '../src/components/WorkLink';
import { isCatalogPage } from '../src/store/catalog';
import { Thumb } from '../src/components/Thumb';
import { showFullTitle } from '../src/components/FullTitle';
import { TASTE_ID, useTastePicks } from '../src/components/useTastePicks';
import { playlistName } from '../src/components/PlaylistSheet';
import { useBottomSpace } from '../src/components/dock';
import { useStore } from '../src/store/createStore';
import { addItem, library, removeFromRecent, setItemInPlaylist } from '../src/store/library';
import { RECENT_ID, itemsOf } from '../src/store/playlists';
import { c, pad, radius } from '../src/theme';
import { useT } from '../src/i18n';

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return id === TASTE_ID ? <TasteList /> : <OwnList id={id} />;
}

/** "Based on your taste" (D64): automatic, read-only. Tapping a work opens its page. */
function TasteList() {
  const bottom = useBottomSpace(false);
  const picks = useTastePicks();
  const t = useT();
  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: t('taste.name') }} />
      <FlatList
        data={picks}
        keyExtractor={(p) => p.url}
        contentContainerStyle={{ paddingBottom: bottom }}
        ListHeaderComponent={<Text style={s.tasteHint}>{t('taste.hint')}</Text>}
        ListEmptyComponent={<Text style={s.empty}>{t('taste.empty')}</Text>}
        renderItem={({ item: p }) => (
          <WorkLink url={p.url} title={p.title} thumb={p.thumb}>
            <TasteRow title={p.title} thumb={p.thumb} />
          </WorkLink>
        )}
      />
    </View>
  );
}

function TasteRow({ title, thumb, onPress }: { title: string; thumb?: string } & Opens) {
  return (
    <Pressable style={({ pressed }) => [s.row, pressed && { backgroundColor: c.surface }]} onPress={onPress} onLongPress={() => showFullTitle(title)}>
      <ZoomFrom style={s.rowThumb}>
        <Thumb uri={thumb} title={title} style={s.cover} onPress={onPress} />
      </ZoomFrom>
      <Text style={s.rowTitle} numberOfLines={2}>
        {title}
      </Text>
    </Pressable>
  );
}

function OwnList({ id }: { id: string | undefined }) {
  const bottom = useBottomSpace(false);
  const isRecent = id === RECENT_ID;
  const playlist = useStore(library, (s) => s.playlists.find((p) => p.id === id));
  const recent = useStore(library, (s) => s.recent);
  const allItems = useStore(library, (s) => s.items);
  const positions = useStore(library, (s) => s.positions);
  const [url, setUrl] = useState('');
  const t = useT();

  const ids = isRecent ? recent : (playlist?.itemIds ?? []);
  const items = itemsOf(ids, allItems);
  const title = isRecent ? t('pl.recent') : playlist ? playlistName(playlist, t) : '';

  const add = () => {
    const u = url.trim();
    if (!/^https?:\/\/\S+$/i.test(u)) {
      Alert.alert(t('lib.notLink'), t('lib.notLinkBody'));
      return;
    }
    if (!playlist) return;
    const item = addItem(u);
    setItemInPlaylist(playlist.id, item.id, true);
    setUrl('');
    if (isCatalogPage(item.url)) router.push({ pathname: '/item', params: { url: item.url } });
    else openPlayer(item.id);
  };

  const remove = (itemId: string, itemTitle: string) =>
    Alert.alert(isRecent ? t('pl.removeRecentAsk') : t('pl.removeAsk'), itemTitle, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('pl.removeOk'),
        style: 'destructive',
        onPress: () => (isRecent ? removeFromRecent(itemId) : playlist && setItemInPlaylist(playlist.id, itemId, false)),
      },
    ]);

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title }} />
      {!isRecent && playlist ? (
        <View style={s.inputRow}>
          <TextInput
            style={s.input}
            value={url}
            onChangeText={setUrl}
            placeholder={t('lib.placeholder')}
            placeholderTextColor={c.faint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            onSubmitEditing={add}
          />
          <Pressable style={s.addBtn} onPress={add}>
            <Text style={s.addText}>{t('lib.add')}</Text>
          </Pressable>
        </View>
      ) : null}

      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ paddingBottom: bottom }}
        ListEmptyComponent={<Text style={s.empty}>{isRecent ? t('pl.recentEmpty') : t('pl.empty')}</Text>}
        renderItem={({ item }) => (
          <ItemRow item={item} position={positions[item.id]} onLongPress={() => remove(item.id, item.title)} />
        )}
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  inputRow: { flexDirection: 'row', gap: 8, padding: pad },
  input: {
    flex: 1,
    backgroundColor: c.raised,
    borderRadius: radius,
    color: c.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  addBtn: { backgroundColor: c.raised, borderRadius: radius, paddingHorizontal: 16, justifyContent: 'center' },
  addText: { color: c.text, fontWeight: '600' },
  empty: { color: c.faint, textAlign: 'center', marginTop: 48, paddingHorizontal: pad, lineHeight: 19 },
  tasteHint: { color: c.faint, fontSize: 12, paddingHorizontal: pad, paddingVertical: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: pad,
    paddingVertical: 8,
  },
  rowThumb: { width: 96, height: 72, borderRadius: 10, overflow: 'hidden' },
  cover: { width: '100%', height: '100%', borderRadius: 10 },
  rowTitle: { color: c.text, fontSize: 15, lineHeight: 20, fontWeight: '500', flex: 1 },
});
