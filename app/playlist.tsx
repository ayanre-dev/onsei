// One playlist, or Recently played (D61): its works, newest first, with progress. Long-press a
// work to remove it from this list (the work and its resume position stay). In a playlist, a
// direct audio link can be pasted and goes into it. No requests.

import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ItemRow, openItem } from '../src/components/ItemRow';
import { Thumb } from '../src/components/Thumb';
import { showFullTitle } from '../src/components/FullTitle';
import { TASTE_ID, useTastePicks } from '../src/components/useTastePicks';
import { playlistName } from '../src/components/PlaylistSheet';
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
  const picks = useTastePicks();
  const t = useT();
  const open = (url: string, thumb?: string) => router.push({ pathname: '/item', params: { url, ...(thumb ? { thumb } : {}) } });
  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: t('taste.name') }} />
      <FlatList
        data={picks}
        keyExtractor={(p) => p.url}
        contentContainerStyle={{ paddingBottom: 40 }}
        ListHeaderComponent={<Text style={s.tasteHint}>{t('taste.hint')}</Text>}
        ListEmptyComponent={<Text style={s.empty}>{t('taste.empty')}</Text>}
        renderItem={({ item: p }) => (
          <Pressable style={({ pressed }) => [s.row, pressed && { backgroundColor: c.surface }]} onPress={() => open(p.url, p.thumb)} onLongPress={() => showFullTitle(p.title)}>
            <Thumb uri={p.thumb} title={p.title} style={s.rowThumb} onPress={() => open(p.url, p.thumb)} />
            <Text style={s.rowTitle} numberOfLines={2}>
              {p.title}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

function OwnList({ id }: { id: string | undefined }) {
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
    openItem(item);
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
        contentContainerStyle={{ paddingBottom: 40 }}
        ListEmptyComponent={<Text style={s.empty}>{isRecent ? t('pl.recentEmpty') : t('pl.empty')}</Text>}
        renderItem={({ item }) => (
          <ItemRow item={item} position={positions[item.id]} onLongPress={() => remove(item.id, item.title)} />
        )}
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  inputRow: { flexDirection: 'row', gap: 8, padding: pad },
  input: {
    flex: 1,
    backgroundColor: c.surface,
    borderColor: c.border,
    borderWidth: StyleSheet.hairlineWidth,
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
    gap: 12,
    paddingHorizontal: pad,
    paddingVertical: 14,
    borderBottomColor: c.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowThumb: { width: 72, height: 54, borderRadius: 6 },
  rowTitle: { color: c.text, fontSize: 16, flex: 1 },
});
