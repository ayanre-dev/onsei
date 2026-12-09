// Browse: the site's menu, search and a 2-column grid, rendered natively from parsed HTML.
// One page request per user action. The next page loads only after the person scrolls to the
// end and the previous load has finished; nothing is prefetched.

import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ListingView, useListing } from '../../src/components/Listing';
import { type CatalogMenuEntry, hasCatalog, homeUrl, searchUrl, siteName } from '../../src/store/catalog';
import { c, pad, radius } from '../../src/theme';

export default function Browse() {
  const state = useListing(homeUrl);
  const { load, abort, current, menu } = state;
  const [query, setQuery] = useState('');

  // Opening Browse loads the home listing once (served from cache when fresh).
  useEffect(() => {
    if (hasCatalog()) void load(homeUrl(), 'replace');
    return abort;
  }, [load, abort]);

  if (!hasCatalog()) {
    return (
      <View style={s.screen}>
        <Text style={s.empty}>No site configured.</Text>
      </View>
    );
  }

  const search = () => {
    const q = query.trim();
    if (q) void load(searchUrl(q), 'replace');
  };

  const home = homeUrl();
  const chips: CatalogMenuEntry[] = [{ label: 'Home', url: home }, ...menu.filter((m) => m.url !== home)];

  return (
    <View style={s.screen}>
      <View style={s.searchRow}>
        <TextInput
          style={s.input}
          value={query}
          onChangeText={setQuery}
          placeholder={`Search ${siteName()}`}
          placeholderTextColor={c.faint}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={search}
        />
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {chips.map((m) => {
            const on = m.url === current;
            return (
              <Pressable
                key={m.url}
                style={[s.chip, on && s.chipOn]}
                onPress={() => !on && void load(m.url, 'replace')}
              >
                <Text style={[s.chipText, on && s.chipTextOn]} numberOfLines={1}>
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ListingView state={state} />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  searchRow: { paddingHorizontal: pad, paddingTop: 8, paddingBottom: 6 },
  input: {
    backgroundColor: c.surface,
    borderColor: c.border,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius,
    color: c.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  chips: { paddingHorizontal: pad, paddingVertical: 8, gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderColor: c.border,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: c.surface,
    maxWidth: 200,
  },
  chipOn: { backgroundColor: c.text, borderColor: c.text },
  chipText: { color: c.muted, fontSize: 13 },
  chipTextOn: { color: c.bg, fontWeight: '600' },
  empty: { color: c.faint, textAlign: 'center', marginTop: 48 },
});
