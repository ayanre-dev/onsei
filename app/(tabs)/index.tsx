// Browse: the site's menu, search and a 2-column grid, rendered natively from parsed HTML.
// One page request per user action. The next page loads only after the person scrolls to the
// end and the previous load has finished; nothing is prefetched.

import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ErrorBanner } from '../../src/components/ErrorBanner';
import { OfflineNote } from '../../src/components/OfflineNote';
import { THUMB_ASPECT, Thumb } from '../../src/components/Thumb';
import { AppError, isAppError } from '../../src/errors';
import {
  type CatalogListing,
  type CatalogMenuEntry,
  completeCheckThenRetry,
  hasCatalog,
  homeUrl,
  loadListing,
  searchUrl,
  siteName,
} from '../../src/store/catalog';
import { c, pad, radius } from '../../src/theme';

type Card = CatalogListing['items'][number];
type Mode = 'replace' | 'more' | 'refresh';

export default function Browse() {
  const [current, setCurrent] = useState<string | null>(null);
  const [menu, setMenu] = useState<CatalogMenuEntry[]>([]);
  const [items, setItems] = useState<Card[]>([]);
  const [next, setNext] = useState<string | undefined>();
  const [busy, setBusy] = useState<Mode | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [query, setQuery] = useState('');
  /** Offline and showing a saved copy: when it was saved. */
  const [offlineCopy, setOfflineCopy] = useState<number | undefined>();
  const failed = useRef<{ url: string; mode: Mode } | null>(null);
  const inflight = useRef<AbortController | null>(null);
  /** The person has scrolled since the last page arrived (guards against auto-chaining pages). */
  const scrolled = useRef(false);

  const load = useCallback(async (url: string, mode: Mode) => {
    if (mode === 'more' && inflight.current) return;
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    setBusy(mode);
    setError(null);
    if (mode !== 'more') setCurrent(url);
    try {
      const page = await loadListing(url, { refresh: mode === 'refresh', signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setItems((prev) => {
        if (mode !== 'more') return page.items;
        const seen = new Set(prev.map((i) => i.url));
        return [...prev, ...page.items.filter((i) => !seen.has(i.url))];
      });
      if (page.menu.length) setMenu(page.menu);
      setNext(page.nextPage);
      if (mode !== 'more' || page.offlineCopy != null) setOfflineCopy(page.offlineCopy);
      failed.current = null;
      scrolled.current = false;
    } catch (e) {
      if (ctrl.signal.aborted) return;
      if (isAppError(e) && e.kind === 'aborted') return;
      failed.current = { url, mode };
      setError(isAppError(e) ? e : new AppError('network', String(e)));
    } finally {
      if (inflight.current === ctrl) {
        inflight.current = null;
        setBusy(null);
      }
    }
  }, []);

  // Opening Browse loads the home listing once (served from cache when fresh).
  useEffect(() => {
    // Fetching on open is the point of this effect; load() sets loading state as it starts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (hasCatalog()) void load(homeUrl(), 'replace');
    return () => inflight.current?.abort();
  }, [load]);

  if (!hasCatalog()) {
    return (
      <View style={s.screen}>
        <Text style={s.empty}>No site configured.</Text>
      </View>
    );
  }

  const retry = () => {
    const f = failed.current;
    if (f) void load(f.url, f.mode);
  };
  const check = () => {
    if (!error) return;
    const f = failed.current ?? { url: current ?? homeUrl(), mode: 'replace' as Mode };
    completeCheckThenRetry(error, () => load(f.url, f.mode)).catch((e) => {
      if (isAppError(e) && e.kind !== 'aborted') setError(e);
    });
  };
  const search = () => {
    const q = query.trim();
    if (q) void load(searchUrl(q), 'replace');
  };
  const onEnd = () => {
    if (next && !busy && !error && scrolled.current) void load(next, 'more');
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

      {offlineCopy != null && (
        <View style={{ paddingHorizontal: pad, paddingBottom: 8 }}>
          <OfflineNote savedAt={offlineCopy} />
        </View>
      )}

      {error && (
        <View style={{ paddingHorizontal: pad, paddingBottom: 8 }}>
          <ErrorBanner error={error} onRetry={retry} onCheck={check} />
        </View>
      )}

      {busy === 'replace' && items.length === 0 ? (
        <Skeleton />
      ) : (
        <FlashList
          data={items}
          numColumns={2}
          keyExtractor={(i) => i.url}
          contentContainerStyle={{ paddingHorizontal: pad - 6, paddingBottom: 40 }}
          refreshing={busy === 'refresh'}
          onRefresh={() => current && void load(current, 'refresh')}
          onScrollBeginDrag={() => (scrolled.current = true)}
          onEndReached={onEnd}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={busy ? null : <Text style={s.empty}>Nothing here.</Text>}
          ListFooterComponent={
            busy === 'more' ? <ActivityIndicator color={c.muted} style={{ margin: 20 }} /> : null
          }
          renderItem={({ item }) => <Cell card={item} />}
        />
      )}
    </View>
  );
}

function Cell({ card }: { card: Card }) {
  const open = () => router.push({ pathname: '/item', params: { url: card.url, ...(card.thumb ? { thumb: card.thumb } : {}) } });
  return (
    <Pressable style={s.cell} onPress={open}>
      <Thumb uri={card.thumb} title={card.title} style={s.thumb} onPress={open} />
      <Text style={s.cellTitle} numberOfLines={2}>
        {card.title}
      </Text>
    </Pressable>
  );
}

function Skeleton() {
  return (
    <View style={[s.skeleton, { paddingHorizontal: pad - 6 }]}>
      {Array.from({ length: 6 }, (_, i) => (
        <View key={i} style={s.skelCell}>
          <View style={[s.thumb, { backgroundColor: c.surface }]} />
          <View style={[s.bar, { width: '80%' }]} />
          <View style={[s.bar, { width: '50%' }]} />
        </View>
      ))}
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
  cell: { flex: 1, margin: 6, minWidth: 0 },
  thumb: { width: '100%', aspectRatio: THUMB_ASPECT, borderRadius: 8 },
  cellTitle: { color: c.text, fontSize: 13, marginTop: 6, lineHeight: 17 },
  skeleton: { flexDirection: 'row', flexWrap: 'wrap' },
  skelCell: { width: '50%', padding: 6 },
  bar: { height: 10, borderRadius: 4, backgroundColor: c.surface, marginTop: 8 },
  empty: { color: c.faint, textAlign: 'center', marginTop: 48 },
});
