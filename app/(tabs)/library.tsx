import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Thumb } from '../../src/components/Thumb';
import { listenProgress } from '../../src/player/sleepMath';
import { isCatalogPage } from '../../src/store/catalog';
import { addItem, hostLabel, library, removeItem } from '../../src/store/library';
import type { Item } from '../../src/types';
import { useStore } from '../../src/store/createStore';
import { c, pad, radius } from '../../src/theme';
import { useT } from '../../src/i18n';

/** Site items open their item screen (description, chapters, comments, Play); direct links have only the player. */
function openItem(item: Item) {
  if (isCatalogPage(item.url)) router.push({ pathname: '/item', params: { url: item.url } });
  else router.push(`/player/${item.id}`);
}

export default function Library() {
  const items = useStore(library, (s) => s.items);
  const positions = useStore(library, (s) => s.positions);
  const [url, setUrl] = useState('');
  const t = useT();

  const add = () => {
    const u = url.trim();
    if (!/^https?:\/\/\S+$/i.test(u)) {
      Alert.alert(t('lib.notLink'), t('lib.notLinkBody'));
      return;
    }
    const item = addItem(u);
    setUrl('');
    openItem(item);
  };

  return (
    <View style={s.screen}>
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

      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ paddingBottom: 40 }}
        ListEmptyComponent={<Text style={s.empty}>{t('lib.empty')}</Text>}
        renderItem={({ item }) => {
          const progress = listenProgress(
            positions[item.id],
            item.duration,
            item.chapters?.map((ch) => ch.start),
          );
          return (
            <Pressable
              style={({ pressed }) => [s.row, pressed && { backgroundColor: c.surface }]}
              onPress={() => openItem(item)}
              onLongPress={() =>
                Alert.alert(t('lib.remove'), item.title, [
                  { text: t('cancel'), style: 'cancel' },
                  { text: t('lib.removeOk'), style: 'destructive', onPress: () => removeItem(item.id) },
                ])
              }
            >
              {item.thumb ? (
                <Thumb uri={item.thumb} title={item.title} style={s.thumb} onPress={() => openItem(item)} />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text style={[s.title, item.gone && { color: c.faint }]} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={s.meta} numberOfLines={1}>
                  {item.gone
                    ? t('lib.gone')
                    : [
                        item.chapters && item.chapters.length > 1 ? t('lib.chapters', { n: item.chapters.length }) : null,
                        progress.label,
                        hostLabel(item.url),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                </Text>
                {progress.fraction > 0 ? (
                  <View style={s.track}>
                    <View style={[s.fill, { width: `${progress.fraction * 100}%` }]} />
                  </View>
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
  addBtn: {
    backgroundColor: c.raised,
    borderRadius: radius,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  addText: { color: c.text, fontWeight: '600' },
  empty: { color: c.faint, textAlign: 'center', marginTop: 48 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: pad,
    paddingVertical: 14,
    borderBottomColor: c.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thumb: { width: 72, height: 54, borderRadius: 6 },
  title: { color: c.text, fontSize: 16 },
  meta: { color: c.muted, fontSize: 12, marginTop: 4 },
  track: { height: 3, borderRadius: 2, backgroundColor: c.border, marginTop: 8, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: c.accent },
});
