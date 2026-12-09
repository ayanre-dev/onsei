// One catalog item: thumbnail, title, description, chapters, comments, Play and Add to Library.
// Opening it is one page request (cached 6 h). Play adds no request of its own: the player
// then makes the single playlist probe.

import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Comments } from '../src/components/Comments';
import { Description } from '../src/components/Description';
import { ErrorBanner } from '../src/components/ErrorBanner';
import { GalleryStrip, GalleryViewer } from '../src/components/Gallery';
import { OfflineNote } from '../src/components/OfflineNote';
import { THUMB_ASPECT, Thumb, clampAspect } from '../src/components/Thumb';
import { AppError, isAppError } from '../src/errors';
import { type CatalogItem, completeCheckThenRetry, loadItemPage, type Offline, saveCatalogItem } from '../src/store/catalog';
import { useStore } from '../src/store/createStore';
import { library } from '../src/store/library';
import { c, pad, radius } from '../src/theme';

const fmt = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

export default function ItemScreen() {
  // thumb: the listing card's image, shown until the page itself is parsed (and if it has none).
  const { url, thumb: cardThumb } = useLocalSearchParams<{ url: string; thumb?: string }>();
  const saved = useStore(library, (s) => s.items.find((i) => i.url === url));
  const [item, setItem] = useState<(CatalogItem & Offline) | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  /** 4:3 like the site until the image itself says otherwise. */
  const [aspect, setAspect] = useState(THUMB_ASPECT);
  const [viewer, setViewer] = useState<number | null>(null);

  const load = useCallback(
    async (refresh = false) => {
      if (!url) return;
      ctrl.current?.abort();
      const c2 = new AbortController();
      ctrl.current = c2;
      setLoading(true);
      setError(null);
      try {
        const it = await loadItemPage(url, { refresh, signal: c2.signal });
        if (!c2.signal.aborted) setItem(it);
      } catch (e) {
        if (c2.signal.aborted || (isAppError(e) && e.kind === 'aborted')) return;
        setError(isAppError(e) ? e : new AppError('network', String(e)));
      } finally {
        if (ctrl.current === c2) {
          ctrl.current = null;
          setLoading(false);
        }
      }
    },
    [url],
  );

  useEffect(() => {
    // Fetching on open is the point of this effect; load() sets loading state as it starts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => ctrl.current?.abort();
  }, [load]);

  const title = item?.title ?? saved?.title ?? '';
  const thumb = item?.thumb ?? saved?.thumb ?? cardThumb;
  const gallery = item?.gallery ?? (thumb ? [thumb] : []);
  const meta = [
    item?.circle ? { label: 'Circle', value: item.circle } : null,
    item?.cv ? { label: 'CV', value: item.cv } : null,
  ].filter((m): m is { label: string; value: string } => m !== null);
  const chapters = item?.chapters ?? saved?.chapters ?? [];

  const play = () => {
    if (!item || !url) return;
    const lib = saveCatalogItem(url, item);
    router.push(`/player/${lib.id}`);
  };
  const add = () => {
    if (item && url) saveCatalogItem(url, item);
  };
  const check = () => {
    if (!error) return;
    completeCheckThenRetry(error, () => load()).catch((e) => {
      if (isAppError(e) && e.kind !== 'aborted') setError(e);
    });
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: pad, paddingBottom: 48 }}>
      <Stack.Screen options={{ title: '' }} />
      <View>
        <Thumb
          uri={thumb}
          title={title || '?'}
          style={[s.thumb, { aspectRatio: aspect }]}
          onAspect={(a) => setAspect(clampAspect(a))}
          onPress={thumb ? () => setViewer(0) : undefined}
        />
        {item?.rj ? (
          <View style={s.rj} pointerEvents="none">
            <Text style={s.rjText}>{item.rj}</Text>
          </View>
        ) : null}
      </View>

      {gallery.length > 1 ? (
        <View style={{ marginTop: 10 }}>
          <GalleryStrip images={gallery} title={title || '?'} onOpen={setViewer} />
        </View>
      ) : null}
      <GalleryViewer images={gallery} title={title || '?'} start={viewer} onClose={() => setViewer(null)} />

      {title ? (
        <Text style={s.title} selectable>
          {title}
        </Text>
      ) : (
        <View style={[s.bar, { width: '70%', marginTop: 16 }]} />
      )}

      {meta.length ? (
        <View style={s.meta}>
          {meta.map((m) => (
            <View key={m.label} style={s.metaRow}>
              <Text style={s.metaLabel}>{m.label}</Text>
              <Text style={s.metaValue} selectable numberOfLines={2}>
                {m.value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {item?.offlineCopy != null && (
        <View style={{ marginTop: 12 }}>
          <OfflineNote savedAt={item.offlineCopy} />
        </View>
      )}

      {error && (
        <View style={{ marginTop: 12 }}>
          <ErrorBanner error={error} onRetry={() => load()} onCheck={check} />
        </View>
      )}

      <View style={s.actions}>
        <Pressable style={[s.play, !item && s.disabled]} onPress={play} disabled={!item}>
          {loading && !item ? (
            <ActivityIndicator color={c.bg} />
          ) : (
            <Text style={s.playText}>▶  Play</Text>
          )}
        </Pressable>
        <Pressable style={[s.secondary, (!item || saved) && s.disabled]} onPress={add} disabled={!item || !!saved}>
          <Text style={s.secondaryText}>{saved ? 'In Library' : 'Add to Library'}</Text>
        </Pressable>
      </View>

      {item?.description ? (
        <>
          <Text style={s.section}>Description</Text>
          <Description key={url} blocks={item.description} title={title} />
        </>
      ) : null}

      <Text style={s.section}>Chapters</Text>
      {chapters.length > 1 ? (
        chapters.map((ch, i) => (
          <View key={`${ch.start}-${i}`} style={s.chapter}>
            <Text style={s.chTime}>{fmt(ch.start)}</Text>
            <Text style={s.chTitle} numberOfLines={2}>
              {ch.title}
            </Text>
          </View>
        ))
      ) : (
        <Text style={s.hint}>{item ? 'No chapters on the page. Plays as one track.' : ' '}</Text>
      )}

      {item ? (
        <>
          <Text style={s.section}>Comments</Text>
          {/* Keyed by page URL so a refreshed page starts its comment paging over. */}
          <Comments key={`${url}:${item.comments?.items[0]?.id ?? ''}`} initial={item.comments ?? { items: [] }} />
        </>
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  thumb: { width: '100%', borderRadius: radius },
  rj: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  rjText: { color: c.text, fontSize: 12, fontWeight: '600', letterSpacing: 0.5, fontVariant: ['tabular-nums'] },
  meta: { marginTop: 10, gap: 4 },
  metaRow: { flexDirection: 'row', gap: 10 },
  metaLabel: { color: c.muted, fontSize: 13, width: 48 },
  metaValue: { color: c.accent, fontSize: 13, flex: 1 },
  title: { color: c.text, fontSize: 20, fontWeight: '600', marginTop: 16, lineHeight: 26 },
  bar: { height: 14, borderRadius: 4, backgroundColor: c.surface },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  play: {
    flex: 1,
    height: 48,
    borderRadius: radius,
    backgroundColor: c.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: { color: c.bg, fontSize: 16, fontWeight: '600' },
  secondary: {
    flex: 1,
    height: 48,
    borderRadius: radius,
    backgroundColor: c.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: c.text, fontSize: 15 },
  disabled: { opacity: 0.4 },
  section: {
    color: c.muted,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: 28,
    marginBottom: 6,
  },
  chapter: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
    borderBottomColor: c.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chTime: { color: c.muted, fontVariant: ['tabular-nums'], width: 64 },
  chTitle: { color: c.text, flex: 1 },
  hint: { color: c.faint, fontSize: 13 },
});
