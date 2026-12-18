// Settings → Favourites (D63): voice actors, circles and tags the person starred, newest first.
// Tap a name to open its list of works (one page load, like any list); tap ★ to remove it.

import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../src/components/Icon';
import { useBottomSpace } from '../src/components/dock';
import { useStore } from '../src/store/createStore';
import { type FavKind, type Favourite, favourites, removeFavourite } from '../src/store/favourites';
import { c, outline, pad, radius, type } from '../src/theme';
import { useT } from '../src/i18n';

const SECTIONS: { kind: FavKind; title: 'fav.cv' | 'fav.circle' | 'fav.tag' }[] = [
  { kind: 'cv', title: 'fav.cv' },
  { kind: 'circle', title: 'fav.circle' },
  { kind: 'tag', title: 'fav.tag' },
];

export default function FavouritesScreen() {
  const bottom = useBottomSpace(false);
  const list = useStore(favourites, (s) => s.list);
  const t = useT();
  const open = (f: Favourite) => router.push({ pathname: '/list', params: { url: f.url, title: f.label } });

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: pad, paddingBottom: bottom }}>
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
                      <Icon name="starOn" size={17} />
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
  screen: { flex: 1 },
  hint: { color: c.faint, fontSize: 12, lineHeight: 17 },
  section: { ...type.section, marginTop: 28, marginBottom: 10 },
  card: { ...outline, backgroundColor: c.surface, borderRadius: radius },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  sep: { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth },
  label: type.body,
  none: { color: c.faint, fontSize: 13, padding: 14 },
});
