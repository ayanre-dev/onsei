// A listing grid (Browse, and the circle / voice actor / tag lists): 2 columns of cards, the
// next page only after the person scrolls to the end and the previous load has finished, pull to
// refresh, offline copy note, error banner. One page request per user action; nothing prefetched.

import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppError, isAppError } from '../errors';
import {
  type CatalogListing,
  type CatalogMenuEntry,
  type SortChoice,
  type SortOption,
  completeCheckThenRetry,
  listSortOf,
  listSortUrl,
  loadListing,
} from '../store/catalog';
import { useStore } from '../store/createStore';
import { settings } from '../store/settings';
import { taste } from '../store/taste';
import { finishedKeys, workKey } from '../store/tasteMath';
import { c, coverRadius, pad, type } from '../theme';
import { useBottomSpace } from './dock';
import { ErrorBanner } from './ErrorBanner';
import { OfflineNote } from './OfflineNote';
import { THUMB_ASPECT, Thumb } from './Thumb';
import { showFullTitle } from './FullTitle';
import { useT } from '../i18n';
import Animated from 'react-native-reanimated';
import { usePressScale } from './usePressScale';
import { type Opens, WorkLink, ZoomFrom } from './WorkLink';

type Card = CatalogListing['items'][number];
export type ListingMode = 'replace' | 'more' | 'refresh';

export function useListing(fallbackUrl: () => string) {
  const [current, setCurrent] = useState<string | null>(null);
  const [menu, setMenu] = useState<CatalogMenuEntry[]>([]);
  /** The sort options the current list's first page offered (D65). */
  const [sorts, setSorts] = useState<SortOption[]>([]);
  /** The grid, once mounted (held in state, set by its ref callback, so nothing reads a ref in render). */
  const [list, attachList] = useState<FlashListRef<Card> | null>(null);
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
      if (mode !== 'more') setSorts(page.sorts ?? []);
      setNext(page.nextPage);
      if (mode !== 'more' || page.offlineCopy != null) setOfflineCopy(page.offlineCopy);
      failed.current = null;
      scrolled.current = false;
    } catch (e) {
      if (ctrl.signal.aborted) return;
      if (isAppError(e) && e.kind === 'aborted') return;
      failed.current = { url, mode };
      // A different list failed: never offer the previous list's sort options for it.
      if (mode === 'replace') setSorts([]);
      setError(isAppError(e) ? e : new AppError('network', String(e)));
    } finally {
      if (inflight.current === ctrl) {
        inflight.current = null;
        setBusy(null);
      }
    }
  }, []);

  const abort = useCallback(() => inflight.current?.abort(), []);
  const scrollToTop = useCallback(
    (animated = true) => {
      try {
        list?.scrollToOffset({ offset: 0, animated });
      } catch {
        // list not mounted yet
      }
    },
    [list],
  );
  /**
   * The same list in another order: one page load. The address is built by the app so every
   * search word and tag is kept. A shuffle always loads fresh (a saved copy would be the same
   * shuffle again); anything else may come from a saved copy like any page.
   */
  const sortBy = (choice: SortChoice) => {
    if (!current || busy) return;
    const url = listSortUrl(current, choice);
    if (url === current && choice.key !== 'random') return;
    scrollToTop(false);
    void load(url, choice.key === 'random' ? 'refresh' : 'replace');
  };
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

  return { current, menu, sorts, items, busy, error, offlineCopy, load, abort, retry, check, onEnd, onScroll, sortBy, scrollToTop, attachList };
}

export type ListingState = ReturnType<typeof useListing>;

export function ListingView({ state, inTabs = false }: { state: ListingState; inTabs?: boolean }) {
  const bottom = useBottomSpace(inTabs);
  const { items, busy, error, offlineCopy, current, attachList, onScroll, onEnd, sorts, sortBy, load, retry, check } = state;
  const t = useT();
  const dimOn = useStore(settings, (st) => st.dimFinished !== false);
  const works = useStore(taste, (st) => st.works);
  // Recomputed only when the taste store changes (a few hundred entries: well under a millisecond).
  const finished = useMemo(() => (dimOn ? finishedKeys({ works, seen: {} }) : new Set<string>()), [dimOn, works]);
  return (
    <>
      <SortRows sorts={sorts} current={current} busy={busy != null} sortBy={sortBy} />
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
          ref={attachList}
          data={items}
          numColumns={2}
          keyExtractor={(i) => i.url}
          contentContainerStyle={{ paddingHorizontal: pad - 6, paddingBottom: bottom }}
          refreshing={busy === 'refresh'}
          onRefresh={() => current && void load(current, 'refresh')}
          onScrollBeginDrag={onScroll}
          onEndReached={onEnd}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={busy ? null : <Text style={s.empty}>{t('list.empty')}</Text>}
          ListFooterComponent={
            busy === 'more' ? <ActivityIndicator color={c.muted} style={{ margin: 20 }} /> : null
          }
          extraData={finished}
          renderItem={({ item }) => (
            <WorkLink url={item.url} title={item.title} thumb={item.thumb}>
              <Cell card={item} dim={finished.has(workKey(item.url))} />
            </WorkLink>
          )}
        />
      )}
    </>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function Cell({ card, dim, onPress }: { card: Card; dim?: boolean } & Opens) {
  const press = usePressScale();
  return (
    <AnimatedPressable style={[s.cell, dim && s.dim, press.style]} {...press.touch} onPress={onPress} onLongPress={() => showFullTitle(card.title)}>
      <ZoomFrom style={s.thumb}>
        <Thumb uri={card.thumb} title={card.title} style={s.fill} {...press.touch} onPress={onPress} />
      </ZoomFrom>
      <Text style={s.cellTitle} numberOfLines={2}>
        {card.title}
      </Text>
    </AnimatedPressable>
  );
}

/**
 * Row 1: how the list is ordered; row 2 (rankings only): the period. Only what the page itself
 * offers is shown, and only when there's a real choice. Disabled while a page is loading so fast
 * taps can't queue several requests.
 */
function SortRows({
  sorts,
  current,
  busy,
  sortBy,
}: {
  sorts: SortOption[];
  current: string | null;
  busy: boolean;
  sortBy: (choice: SortChoice) => void;
}) {
  const t = useT();
  if (!current || sorts.length < 2) return null;
  const now = listSortOf(current);
  const active = sorts.find((o) => o.key === now.key);
  const periods = active && active.periods.length > 1 ? active.periods : [];
  const pick = (o: SortOption) => {
    if (o.key === now.key && o.key !== 'random') return;
    // A ranking opens on the period already chosen if this list offers it, else all time, else its first.
    const period = o.periods.includes(now.period ?? 'all') ? now.period : o.periods.includes('all') ? 'all' : o.periods[0];
    sortBy(period ? { key: o.key, period } : { key: o.key });
  };
  return (
    <View style={[s.sorts, busy ? s.sortsBusy : null]} pointerEvents={busy ? 'none' : 'auto'}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.sortRow}>
        {sorts.map((o) => {
          const on = o.key === now.key;
          return (
            <Pressable key={o.key} onPress={() => pick(o)} hitSlop={4} style={s.sortChip}>
              <Text style={[s.sortText, on && s.sortTextOn]}>{t(`sort.${o.key}`)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {periods.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.sortRow}>
          {periods.map((p) => {
            const on = (now.period ?? 'all') === p;
            return (
              <Pressable key={p} onPress={() => !on && sortBy({ key: now.key, period: p })} hitSlop={4} style={s.periodChip}>
                <Text style={[s.periodText, on && s.periodTextOn]}>{t(`period.${p}`)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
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
  cell: { flex: 1, margin: 6, marginBottom: 12, minWidth: 0 },
  dim: { opacity: 0.38 },
  sorts: { paddingBottom: 4 },
  sortsBusy: { opacity: 0.5 },
  sortRow: { paddingHorizontal: pad, gap: 16, alignItems: 'center', paddingVertical: 4 },
  sortChip: { paddingVertical: 4 },
  sortText: { color: c.faint, fontSize: 15, fontWeight: '600' },
  sortTextOn: { color: c.text },
  periodChip: { paddingVertical: 2 },
  periodText: { color: c.faint, fontSize: 12 },
  periodTextOn: { color: c.text, fontWeight: '600' },
  thumb: { width: '100%', aspectRatio: THUMB_ASPECT, borderRadius: coverRadius, overflow: 'hidden', borderCurve: 'continuous' },
  fill: { width: '100%', height: '100%', borderRadius: coverRadius },
  cellTitle: { ...type.card, marginTop: 8 },
  skeleton: { flexDirection: 'row', flexWrap: 'wrap' },
  skelCell: { width: '50%', padding: 6 },
  bar: { height: 10, borderRadius: 4, backgroundColor: c.surface, marginTop: 8 },
  empty: { color: c.faint, textAlign: 'center', marginTop: 48 },
});

/** The card look shared with the Library's playlist grid (same size as Browse). */
export const cardStyles = { cell: s.cell, thumb: s.thumb, cellTitle: s.cellTitle };
