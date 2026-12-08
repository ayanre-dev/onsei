import { Link, Stack, router } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { addItem, library, removeItem } from '../src/store/library';
import { useStore } from '../src/store/createStore';
import { c, pad, radius } from '../src/theme';

export default function Library() {
  const items = useStore(library, (s) => s.items);
  const positions = useStore(library, (s) => s.positions);
  const [url, setUrl] = useState('');

  const add = () => {
    const u = url.trim();
    if (!/^https?:\/\/\S+$/i.test(u)) {
      Alert.alert('Not a link', 'Paste an http(s) link to an MP3.');
      return;
    }
    const item = addItem(u);
    setUrl('');
    router.push(`/player/${item.id}`);
  };

  return (
    <View style={s.screen}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Link href="/settings" asChild>
              <Pressable hitSlop={10}>
                <Text style={s.link}>Settings</Text>
              </Pressable>
            </Link>
          ),
        }}
      />
      <View style={s.inputRow}>
        <TextInput
          style={s.input}
          value={url}
          onChangeText={setUrl}
          placeholder="Paste an MP3 link"
          placeholderTextColor={c.faint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={add}
        />
        <Pressable style={s.addBtn} onPress={add}>
          <Text style={s.addText}>Add</Text>
        </Pressable>
      </View>

      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ paddingBottom: 40 }}
        ListEmptyComponent={<Text style={s.empty}>Nothing here yet.</Text>}
        renderItem={({ item }) => (
          <Pressable
            style={({ pressed }) => [s.row, pressed && { backgroundColor: c.surface }]}
            onPress={() => router.push(`/player/${item.id}`)}
            onLongPress={() =>
              Alert.alert('Remove?', item.title, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => removeItem(item.id) },
              ])
            }
          >
            <Text style={[s.title, item.gone && { color: c.faint }]} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={s.meta} numberOfLines={1}>
              {item.gone
                ? 'Gone'
                : [
                    item.chapters && item.chapters.length > 1 ? `${item.chapters.length} chapters` : null,
                    positions[item.id] ? 'In progress' : null,
                    new URL(item.url).hostname,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  link: { color: c.muted, fontSize: 15 },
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
    paddingHorizontal: pad,
    paddingVertical: 14,
    borderBottomColor: c.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { color: c.text, fontSize: 16 },
  meta: { color: c.muted, fontSize: 12, marginTop: 4 },
});
