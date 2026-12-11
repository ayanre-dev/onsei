// A listing grid (Browse, and the circle / voice actor / tag lists): 2 columns of cards, the
// next page only after the person scrolls to the end and the previous load has finished, pull to
// refresh, offline copy note, error banner. One page request per user action; nothing prefetched.

import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppError, isAppError } from '../errors';
import { type CatalogListing, type CatalogMenuEntry, completeCheckThenRetry, loadListing } from '../store/catalog';
import { c, pad } from '../theme';
import { ErrorBanner } from './ErrorBanner';
import { OfflineNote } from './OfflineNote';
import { THUMB_ASPECT, Thumb } from './Thumb';
import { useT } from '../i18n';

type Card = CatalogListing['items'][number];
export type ListingMode = 'replace' | 'more' | 'refresh';

export function useListing(fallbackUrl: () => string) {
  const [current, setCurrent] = useState<string | null>(null);
  const [menu, setMenu] = useState<CatalogMenuEntry[]>([]);
  const [items, setItems] = useState<Card[]>([]);
  const [next, setNext] = useState<string | undefined>();
  const [busy, setBusy] = useState<ListingMode | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  /** Offline and showing a saved copy: when it was saved. */
  const [offlineCopy, setOfflineCopy] = useState<number | undefined>();
  const failed = useRef<{ url: string; mode: ListingMode } | null>(null);
  /** When the list's first page shown was downloaded; later pages must not be older (D56). */
  const firstSavedAt = useRef<number | undefined>(undefined);
  const inflight = useRef<AbortController | null>(null);
  /** The person has scrolled since the last page arrived (guards against auto-chaining pages). */
  const scrolled = useRef(false);

  const load = useCallback(async (url: string, mode: ListingMode) => {
    if (mode === 'more' && inflight.current) return;
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    setBusy(mode);
    setError(null);
    if (mode !== 'more') setCurrent(url);
    try {
      const savedAfter = mode === 'more' ? firstSavedAt.current : undefined;
      const page = await loadListing(url, {
        refresh: mode === 'refresh',
        signal: ctrl.signal,
        ...(savedAfter != null ? { savedAfter } : {}),
      });
      if (ctrl.signal.aborted) return;
      if (mode !== 'more') firstSavedAt.current = page.savedAt;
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

  const abort = useCallback(() => inflight.current?.abort(), []);
  const retry = () => {
    const f = failed.current;
    if (f) void load(f.url, f.mode);
  };
  const check = () => {
    if (!error) return;
    const f = failed.current ?? { url: current ?? fallbackUrl(), mode: 'replace' as ListingMode };
    completeCheckThenRetry(error, () => load(f.url, f.mode)).catch((e) => {
      if (isAppError(e) && e.kind !== 'aborted') setError(e);
    });
  };
  const onEnd = () => {
    if (next && !busy && !error && scrolled.current) void load(next, 'more');
  };
  const onScroll = () => {
    scrolled.current = true;
  };

  return { current, menu, items, busy, error, offlineCopy, load, abort, retry, check, onEnd, onScroll };
}

export type ListingState = ReturnType<typeof useListing>;

export function ListingView({ state }: { state: ListingState }) {
  const { items, busy, error, offlineCopy, current } = state;
  const t = useT();
  return (
    <>
      {offlineCopy != null && (
        <View style={{ paddingHorizontal: pad, paddingBottom: 8 }}>
          <OfflineNote savedAt={offlineCopy} />
        </View>
      )}

      {error && (
        <View style={{ paddingHorizontal: pad, paddingBottom: 8 }}>
          <ErrorBanner error={error} onRetry={state.retry} onCheck={state.check} />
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
          onRefresh={() => current && void state.load(current, 'refresh')}
          onScrollBeginDrag={state.onScroll}
          onEndReached={state.onEnd}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={busy ? null : <Text style={s.empty}>{t('list.empty')}</Text>}
          ListFooterComponent={
            busy === 'more' ? <ActivityIndicator color={c.muted} style={{ margin: 20 }} /> : null
          }
          renderItem={({ item }) => <Cell card={item} />}
        />
      )}
    </>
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
  cell: { flex: 1, margin: 6, minWidth: 0 },
  thumb: { width: '100%', aspectRatio: THUMB_ASPECT, borderRadius: 8 },
  cellTitle: { color: c.text, fontSize: 13, marginTop: 6, lineHeight: 17 },
  skeleton: { flexDirection: 'row', flexWrap: 'wrap' },
  skelCell: { width: '50%', padding: 6 },
  bar: { height: 10, borderRadius: 4, backgroundColor: c.surface, marginTop: 8 },
  empty: { color: c.faint, textAlign: 'center', marginTop: 48 },
});

/** The card look shared with the Library's playlist grid (same size as Browse). */
export const cardStyles = { cell: s.cell, thumb: s.thumb, cellTitle: s.cellTitle };
