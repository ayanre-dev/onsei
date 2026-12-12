// Settings → Favourites (D63): voice actors, circles and tags the person starred, newest first.
// Tap a name to open its list of works (one page load, like any list); tap ★ to remove it.

import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../src/store/createStore';
import { type FavKind, type Favourite, favourites, removeFavourite } from '../src/store/favourites';
import { c, pad, radius } from '../src/theme';
import { useT } from '../src/i18n';

const SECTIONS: { kind: FavKind; title: 'fav.cv' | 'fav.circle' | 'fav.tag' }[] = [
  { kind: 'cv', title: 'fav.cv' },
  { kind: 'circle', title: 'fav.circle' },
  { kind: 'tag', title: 'fav.tag' },
];

export default function FavouritesScreen() {
  const list = useStore(favourites, (s) => s.list);
  const t = useT();
  const open = (f: Favourite) => router.push({ pathname: '/list', params: { url: f.url, title: f.label } });

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: pad, paddingBottom: 48 }}>
      <Text style={s.hint}>{t('fav.hint')}</Text>
      {SECTIONS.map(({ kind, title }) => {
        const rows = list.filter((f) => f.kind === kind).sort((a, b) => b.addedAt - a.addedAt);
        return (
          <View key={kind}>
            <Text style={s.section}>{t(title)}</Text>
            <View style={s.card}>
              {rows.length === 0 ? (
                <Text style={[s.none]}>{t('fav.none')}</Text>
              ) : (
                rows.map((f, i) => (
                  <View key={`${f.kind}:${f.key}`} style={[s.row, i > 0 && s.sep]}>
                    <Pressable style={{ flex: 1 }} onPress={() => open(f)} hitSlop={4}>
                      <Text style={s.label} numberOfLines={1}>
                        {f.kind === 'tag' ? `# ${f.label}` : f.label}
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => removeFavourite(f)} hitSlop={10} accessibilityLabel={t('item.favRemove')}>
                      <Text style={s.star}>★</Text>
                    </Pressable>
                  </View>
                ))
              )}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  hint: { color: c.faint, fontSize: 12, lineHeight: 17 },
  section: { color: c.muted, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, marginTop: 24, marginBottom: 6 },
  card: { backgroundColor: c.surface, borderRadius: radius, borderColor: c.border, borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  sep: { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth },
  label: { color: c.text, fontSize: 15 },
  star: { color: c.text, fontSize: 18 },
  none: { color: c.faint, fontSize: 13, padding: 14 },
});
