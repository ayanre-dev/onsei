// One catalog item: thumbnail, title, description, chapters, comments, Play and Add to Library.
// Opening it is one page request (cached 6 h). Play adds no request of its own: the player
// then makes the single playlist probe.

import { Link, Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import TrackPlayer, { State, usePlaybackState } from 'react-native-track-player';
import { openPlayer } from '../src/components/panelStore';
import { Comments } from '../src/components/Comments';
import { Description } from '../src/components/Description';
import { ErrorBanner } from '../src/components/ErrorBanner';
import { GalleryStrip, GalleryViewer } from '../src/components/Gallery';
import { OfflineNote } from '../src/components/OfflineNote';
import { PlaylistSheet } from '../src/components/PlaylistSheet';
import { TrackRow, trackLength } from '../src/components/TrackRow';
import { Icon } from '../src/components/Icon';
import { currentChapterIndex } from '../src/player/seek';
import { activeStream, usePlayer } from '../src/player/state';
import { press, tap } from '../src/haptics';
import { THUMB_ASPECT, Thumb, clampAspect } from '../src/components/Thumb';
import { AppError, isAppError } from '../src/errors';
import { type CatalogItem, type CatalogLink, completeCheckThenRetry, loadItemPage, type Offline, saveCatalogItem } from '../src/store/catalog';
import { useBottomSpace } from '../src/components/dock';
import { useStore } from '../src/store/createStore';
import { library } from '../src/store/library';
import { type FavKind, favourites, isFavourite, toggleFavourite } from '../src/store/favourites';
import { MAX_PICKED, pickTagLink, tags as tagStore } from '../src/store/tags';
import { c, coverRadius, pad, radius, type } from '../src/theme';
import { useT } from '../src/i18n';
import { settings } from '../src/store/settings';

/** Tags shown before "+N more". */
const TAGS_SHOWN = 10;

/** Tracks shown before "Show all". */
const TRACKS_SHOWN = 8;

export default function ItemScreen() {
  const bottom = useBottomSpace(false);
  // title, thumb: what the card showed, until the page itself is parsed (and if it has none).
  const { url, thumb: cardThumb, title: cardTitle } = useLocalSearchParams<{ url: string; thumb?: string; title?: string }>();
  const saved = useStore(library, (s) => s.items.find((i) => i.url === url));
  /** In at least one playlist (Recently played doesn't count). */
  const inPlaylist = useStore(library, (s) => (saved ? s.playlists.some((p) => p.itemIds.includes(saved.id)) : false));
  /** The library item the "Save to" sheet is open for. */
  const [sheetFor, setSheetFor] = useState<string | null>(null);
  const [item, setItem] = useState<(CatalogItem & Offline) | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  /** 4:3 like the site until the image itself says otherwise. */
  const [aspect, setAspect] = useState(THUMB_ASPECT);
  const [viewer, setViewer] = useState<number | null>(null);
  const t = useT();
  const showTags = useStore(settings, (st) => st.showTags);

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

  const title = item?.title ?? saved?.title ?? cardTitle ?? '';
  const thumb = item?.thumb ?? saved?.thumb ?? cardThumb;
  const gallery = item?.gallery ?? (thumb ? [thumb] : []);
  const [allTags, setAllTags] = useState(false);
  const openList = (link: CatalogLink, prefix: string) =>
    router.push({ pathname: '/list', params: { url: link.url, title: prefix ? `${prefix}: ${link.label}` : link.label } });
  const tags = item?.tags ?? [];
  const [addedNote, setAddedNote] = useState<string | null>(null);
  const picked = useStore(tagStore, (st) => st.picked);
  const pickedSlugs = new Set(tags.filter((t) => picked.some((p) => t.url.toLowerCase().includes(`/tag/${p.slug}/`))).map((t) => t.url));
  const shownTags = allTags ? tags : tags.slice(0, TAGS_SHOWN);
  const chapters = item?.chapters ?? saved?.chapters ?? [];
  const [allTracks, setAllTracks] = useState(false);
  /** The track being played, if this work is the one in the player (-1 = not). */
  const playingTrack = usePlayer((p) => (saved && activeStream(p)?.itemId === saved.id ? currentChapterIndex(chapters, p.position) : -1));

  /** This work's audio is running: the big button pauses it, like the mini player's. */
  const playingThis = usePlaybackState().state === State.Playing && playingTrack >= 0;

  const play = () => {
    if (!item || !url) return;
    if (playingThis) {
      tap();
      return void TrackPlayer.pause();
    }
    openPlayer(saveCatalogItem(url, item).id);
  };
  // Opens the "Save to" sheet; saving the work's details costs no request.
  const add = () => {
    if (item && url) setSheetFor(saveCatalogItem(url, item).id);
  };
  const check = () => {
    if (!error) return;
    completeCheckThenRetry(error, () => load()).catch((e) => {
      if (isAppError(e) && e.kind !== 'aborted') setError(e);
    });
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: pad, paddingBottom: bottom }}>
      <Stack.Screen options={{ title: '' }} />
      <View style={s.head}>
        {/* The card's cover lands here when the page grows out of it (D80). */}
        <Link.AppleZoomTarget>
          <View style={[s.thumb, { aspectRatio: aspect }]} collapsable={false}>
            <Thumb
              uri={thumb}
              title={title || '?'}
              style={s.cover}
              onAspect={(a) => setAspect(clampAspect(a))}
              onPress={thumb ? () => setViewer(0) : undefined}
            />
          </View>
        </Link.AppleZoomTarget>
        <View style={{ flex: 1 }}>
          {item?.rj || chapters.length > 1 ? (
            <Text style={s.kicker}>
              {[item?.rj, chapters.length > 1 ? t('prog.tracks', { n: chapters.length }) : null].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          {title ? (
            <Text style={s.title} selectable>
              {title}
            </Text>
          ) : (
            <>
              <View style={[s.bar, { width: '90%' }]} />
              <View style={[s.bar, { width: '60%', marginTop: 10 }]} />
            </>
          )}
        </View>
      </View>
      <GalleryViewer images={gallery} title={title || '?'} start={viewer} onClose={() => setViewer(null)} />
      <PlaylistSheet itemId={sheetFor} onClose={() => setSheetFor(null)} />

      {item?.circle || item?.cv ? (
        <View style={s.meta}>
          {item.circle ? (
            <View style={s.metaRow}>
              <Text style={s.metaLabel}>{t('item.circle')}</Text>
              <View style={s.metaValues}>
                {item.circleUrl ? (
                  <View style={s.linkStar}>
                    <Pressable onPress={() => openList({ label: item.circle!, url: item.circleUrl! }, t('item.circle'))} hitSlop={6}>
                      <Text style={[s.metaValue, s.link]}>{item.circle}</Text>
                    </Pressable>
                    <FavStar kind="circle" link={{ label: item.circle, url: item.circleUrl }} />
                  </View>
                ) : (
                  <Text style={s.metaValue}>{item.circle}</Text>
                )}
              </View>
            </View>
          ) : null}
          {item.cv ? (
            <View style={s.metaRow}>
              <Text style={s.metaLabel}>{t('item.cv')}</Text>
              <View style={s.metaValues}>
                {item.cvLinks?.length ? (
                  item.cvLinks.map((l) => (
                    <View key={l.url} style={s.linkStar}>
                      <Pressable onPress={() => openList(l, t('item.cv'))} hitSlop={6}>
                        <Text style={[s.metaValue, s.link]}>{l.label}</Text>
                      </Pressable>
                      <FavStar kind="cv" link={l} />
                    </View>
                  ))
                ) : (
                  <Text style={s.metaValue}>{item.cv}</Text>
                )}
              </View>
            </View>
          ) : null}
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
            <>
              <Icon name={playingThis ? 'pause' : 'play'} size={16} color={c.bg} />
              <Text style={s.playText}>{playingThis ? t('mini.pause') : t('item.play')}</Text>
            </>
          )}
        </Pressable>
        <Pressable style={[s.secondary, !item && s.disabled]} onPress={add} disabled={!item}>
          <Icon name={inPlaylist ? 'saved' : 'save'} size={16} />
          <Text style={s.secondaryText}>{inPlaylist ? t('item.inLibrary') : t('item.addToLibrary')}</Text>
        </Pressable>
      </View>

      <Text style={s.section}>{t('player.tracks')}</Text>
      {chapters.length > 1 ? (
        <View style={s.tracks}>
          {(allTracks ? chapters : chapters.slice(0, TRACKS_SHOWN)).map((ch, i) => (
            <TrackRow
              key={`${ch.start}-${i}`}
              chapter={ch}
              index={i}
              length={trackLength(chapters, i, saved?.duration)}
              active={i === playingTrack}
            />
          ))}
          {chapters.length > TRACKS_SHOWN ? (
            <Pressable style={s.allTracks} onPress={() => setAllTracks((v) => !v)}>
              <Text style={s.allTracksText}>{allTracks ? t('showLess') : t('item.allTracks', { n: chapters.length })}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <Text style={s.hint}>{item ? t('item.noChapters') : ' '}</Text>
      )}

      {gallery.length > 1 ? (
        <View style={{ marginTop: 28 }}>
          <GalleryStrip images={gallery} title={title || '?'} onOpen={setViewer} />
        </View>
      ) : null}

      {showTags && tags.length ? (
        <View style={s.tags}>
          {shownTags.map((tag) => (
            <Pressable
              key={tag.url}
              style={[s.tag, pickedSlugs.has(tag.url) && s.tagPicked]}
              onPress={() => openList(tag, '')}
              onLongPress={() => {
                press();
                const r = pickTagLink(tag);
                if (r === 'added' || r === 'already') setAddedNote(t('item.tagAdded', { tag: tag.label }));
                else if (r === 'full') setAddedNote(t('browse.tagLimit', { n: MAX_PICKED }));
              }}
              delayLongPress={350}
            >
              <Text style={s.tagText} numberOfLines={1}>
                {tag.label}
              </Text>
              <FavStar kind="tag" link={tag} />
            </Pressable>
          ))}
          {tags.length > TAGS_SHOWN ? (
            <Pressable style={[s.tag, s.tagMore]} onPress={() => setAllTags((v) => !v)}>
              <Text style={s.tagText}>{allTags ? t('showLess') : t('item.moreTags', { n: tags.length - TAGS_SHOWN })}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {showTags && tags.length ? <Text style={s.tagHint}>{addedNote ?? t('item.tagHint')}</Text> : null}

      {item?.description ? (
        <>
          <Text style={s.section}>{t('item.description')}</Text>
          <Description key={url} blocks={item.description} title={title} />
        </>
      ) : null}

      {item ? (
        <>
          <Text style={s.section}>{t('item.comments')}</Text>
          {/* Keyed by page URL so a refreshed page starts its comment paging over. */}
          <Comments key={`${url}:${item.comments?.items[0]?.id ?? ''}`} initial={item.comments ?? { items: [] }} />
        </>
      ) : null}
    </ScrollView>
  );
}

/** ☆ / ★ after a voice actor, circle or tag (D63). Stored on the phone; no request. */
function FavStar({ kind, link }: { kind: FavKind; link: CatalogLink }) {
  const t = useT();
  const on = useStore(favourites, (st) => isFavourite(st.list, kind, link.url));
  return (
    <Pressable
      onPress={() => {
        tap();
        toggleFavourite(kind, link.label, link.url);
      }}
      hitSlop={8}
      accessibilityLabel={on ? t('item.favRemove') : t('item.favAdd')}
    >
      <Icon name={on ? 'starOn' : 'star'} size={13} color={on ? c.text : c.faint} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  head: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  thumb: { width: 152 },
  cover: { width: '100%', height: '100%', borderRadius: coverRadius },
  kicker: { color: c.muted, fontSize: 12, marginBottom: 6, fontVariant: ['tabular-nums'] },
  meta: { marginTop: 18, gap: 6 },
  metaRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  metaLabel: { color: c.muted, fontSize: 13, width: 48, lineHeight: 20 },
  metaValues: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  metaValue: { color: c.accent, fontSize: 13, lineHeight: 20 },
  link: { color: c.text, textDecorationLine: 'underline', textDecorationColor: c.faint },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 28 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: c.raised,
    borderColor: 'transparent',
    borderWidth: 1,
    maxWidth: '100%',
  },
  tagMore: { backgroundColor: c.surface },
  linkStar: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tagPicked: { borderColor: c.accent },
  tagHint: { color: c.faint, fontSize: 12, marginTop: 8 },
  tagText: { color: c.accent, fontSize: 12, flexShrink: 1 },
  title: { color: c.text, fontSize: 17, fontWeight: '700', lineHeight: 23 },
  bar: { height: 14, borderRadius: 4, backgroundColor: c.surface },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  play: {
    flex: 1,
    height: 48,
    flexDirection: 'row',
    gap: 8,
    borderRadius: radius,
    backgroundColor: c.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: { color: c.bg, fontSize: 15, fontWeight: '600' },
  secondary: {
    flex: 1,
    height: 48,
    flexDirection: 'row',
    gap: 8,
    borderRadius: radius,
    backgroundColor: c.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: c.text, fontSize: 15 },
  disabled: { opacity: 0.4 },
  section: { ...type.section, marginTop: 32, marginBottom: 8 },
  tracks: { marginHorizontal: -8 },
  allTracks: { height: 44, justifyContent: 'center', paddingHorizontal: 8 },
  allTracksText: { color: c.accent, fontSize: 14, fontWeight: '600' },
  hint: { color: c.faint, fontSize: 13 },
});
