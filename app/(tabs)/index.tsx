// Browse: the site's menu, search and a 2-column grid, rendered natively from parsed HTML.
// One page request per user action. The next page loads only after the person scrolls to the
// end and the previous load has finished; nothing is prefetched.

import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ListingView, useListing } from '../../src/components/Listing';
import { type CatalogMenuEntry, hasCatalog, homeUrl, searchUrl, siteName } from '../../src/store/catalog';
import { useStore } from '../../src/store/createStore';
import { canStackTags, clearPicked, pickTag, stackedUrl, suggestTags, tags, unpickTag } from '../../src/store/tags';
import { c, pad, radius } from '../../src/theme';
import { useT } from '../../src/i18n';

export default function Browse() {
  const state = useListing(homeUrl);
  const { load, abort, current, menu } = state;
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const t = useT();
  const picked = useStore(tags, (s) => s.picked);
  // Re-read when the known list changes (tags learned from an item just opened).
  const known = useStore(tags, (s) => s.known);
  const suggestions = focused && canStackTags() && known ? suggestTags(query) : [];

  // Opening Browse loads the home listing once (served from cache when fresh).
  useEffect(() => {
    if (hasCatalog()) void load(homeUrl(), 'replace');
    return abort;
  }, [load, abort]);

  if (!hasCatalog()) {
    return (
      <View style={s.screen}>
        <Text style={s.empty}>{t('browse.noSite')}</Text>
      </View>
    );
  }

  /** Stacked tags (+ any text, which may hold "-word" exclusions) or a plain text search. */
  const search = () => {
    const q = query.trim();
    const url = stackedUrl(q) ?? (q ? searchUrl(q) : undefined);
    if (url) void load(url, 'replace');
  };
  const addTag = (t: { slug: string; label: string }) => {
    pickTag(t);
    setQuery('');
  };

  const home = homeUrl();
  const chips: CatalogMenuEntry[] = [{ label: t('browse.home'), url: home }, ...menu.filter((m) => m.url !== home)];

  return (
    <View style={s.screen}>
      <View style={s.searchRow}>
        <TextInput
          style={s.input}
          value={query}
          onChangeText={setQuery}
          placeholder={t('browse.search', { site: siteName() })}
          placeholderTextColor={c.faint}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={search}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {picked.length ? (
          <View style={s.picked}>
            {picked.map((tag) => (
              <Pressable key={tag.slug} style={s.pickedChip} onPress={() => unpickTag(tag.slug)} hitSlop={4}>
                <Text style={s.pickedText} numberOfLines={1}>
                  # {tag.label}
                </Text>
                <Text style={s.pickedX}>×</Text>
              </Pressable>
            ))}
            <Pressable onPress={search} style={s.go} hitSlop={6}>
              <Text style={s.goText}>{t('browse.go')}</Text>
            </Pressable>
            {picked.length > 1 ? (
              <Pressable onPress={clearPicked} hitSlop={6}>
                <Text style={s.clear}>{t('browse.clear')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {suggestions.length ? (
          <View style={s.suggest}>
            {suggestions.map((tag) => (
              <Pressable key={tag.slug} style={s.suggestRow} onPress={() => addTag(tag)}>
                <Text style={s.suggestHash}>#</Text>
                <Text style={s.suggestText} numberOfLines={1}>
                  {tag.label}
                </Text>
                <Text style={s.suggestAdd}>{t('browse.addTag')}</Text>
              </Pressable>
            ))}
          </View>
        ) : focused && !query && canStackTags() ? (
          <Text style={s.tip}>{t('browse.tip')}</Text>
        ) : null}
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
  picked: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 8 },
  pickedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: c.text,
    maxWidth: '100%',
  },
  pickedText: { color: c.bg, fontSize: 12, fontWeight: '600', flexShrink: 1 },
  pickedX: { color: c.bg, fontSize: 14, fontWeight: '700' },
  go: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderColor: c.border, borderWidth: StyleSheet.hairlineWidth },
  goText: { color: c.text, fontSize: 12, fontWeight: '600' },
  clear: { color: c.muted, fontSize: 12, paddingHorizontal: 4 },
  suggest: {
    marginTop: 6,
    borderRadius: radius,
    backgroundColor: c.surface,
    borderColor: c.border,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomColor: c.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  suggestHash: { color: c.faint, fontSize: 14 },
  suggestText: { color: c.text, fontSize: 14, flex: 1 },
  suggestAdd: { color: c.muted, fontSize: 12 },
  tip: { color: c.faint, fontSize: 12, marginTop: 6, lineHeight: 16 },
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
