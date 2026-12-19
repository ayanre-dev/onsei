// Home (D76): carry on with the last work, a different "Picked for you" every time, Recently
// played and Listen later. Everything is already on the phone: this screen never loads a site
// page. Only covers on screen are loaded, through the censor like everywhere else.

import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { type ComponentRef, type ReactElement, type ReactNode, cloneElement, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { showFullTitle } from '../../src/components/FullTitle';
import { Icon } from '../../src/components/Icon';
import { openPlayer } from '../../src/components/panelStore';
import { usePressScale } from '../../src/components/usePressScale';
import { type Opens, WorkLink, ZoomFrom } from '../../src/components/WorkLink';
import { isCatalogPage } from '../../src/store/catalog';
import { THUMB_ASPECT, Thumb, clampAspect } from '../../src/components/Thumb';
import { onHomeTabPress } from '../../src/components/browseTab';
import { TASTE_ID, useTastePicks } from '../../src/components/useTastePicks';
import { tap } from '../../src/haptics';
import { type TextKey, useT } from '../../src/i18n';
import { listenProgress } from '../../src/player/sleepMath';
import { useBottomSpace } from '../../src/components/dock';
import { useStore } from '../../src/store/createStore';
import { NEW_MIX_AFTER_MS, continueItem, home, newMix, topUpMix } from '../../src/store/home';
import type { HomePick, PickKind } from '../../src/store/homeMath';
import { favourites } from '../../src/store/favourites';
import { library } from '../../src/store/library';
import { LATER_ID, RECENT_ID, itemsOf } from '../../src/store/playlists';
import { settings } from '../../src/store/settings';
import { taste } from '../../src/store/taste';
import { TASTE_MIN } from '../../src/store/tasteMath';
import { c, coverRadius, outline, pad, radius, type } from '../../src/theme';
import type { Item } from '../../src/types';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const ROW_MAX = 12;
const GAP = 12;
const SMALL_W = 148;
const WHY: Record<PickKind, TextKey> = {
  fit: 'home.fit',
  similar: 'home.similar',
  saved: 'home.saved',
  again: 'home.again',
  opened: 'home.opened',
};

const openList = (id: string) => router.push({ pathname: '/playlist', params: { id } });

export default function Home() {
  const bottom = useBottomSpace(true);
  const t = useT();
  const items = useStore(library, (s) => s.items);
  const recentIds = useStore(library, (s) => s.recent);
  const playlists = useStore(library, (s) => s.playlists);
  const positions = useStore(library, (s) => s.positions);
  const picks = useStore(home, (s) => s.picks);
  const works = useStore(taste, (s) => s.works);
  const tasteList = useTastePicks();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  // A new mix when the app opens, when it comes back after a while, and on a Home tab tap.
  useEffect(() => {
    newMix();
    let leftAt = 0;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') leftAt = Date.now();
      else if (s === 'active' && leftAt && Date.now() - leftAt > NEW_MIX_AFTER_MS) {
        leftAt = 0;
        newMix();
      }
    });
    const off = onHomeTabPress(() => {
      scroll.current?.scrollTo({ y: 0, animated: true });
      newMix();
    });
    return () => {
      sub.remove();
      off();
    };
  }, []);
  // Old works are learned in the background just after startup: fill the row as they arrive.
  useEffect(() => topUpMix(), [works]);

  const recent = useMemo(() => itemsOf(recentIds, items).slice(0, ROW_MAX), [recentIds, items]);
  const later = useMemo(
    () => itemsOf(playlists.find((p) => p.id === LATER_ID)?.itemIds ?? [], items).slice(0, ROW_MAX),
    [playlists, items],
  );
  const favList = useStore(favourites, (s) => s.list);
  const cvs = useMemo(() => favList.filter((f) => f.kind === 'cv').sort((a, b) => b.addedAt - a.addedAt), [favList]);
  const next = continueItem(items, recentIds, positions);

  return (
    <ScrollView
      ref={scroll}
      style={s.screen}
      contentContainerStyle={{ paddingTop: 8, paddingBottom: bottom, gap: 32 }}
      refreshControl={
        <RefreshControl
          refreshing={false}
          onRefresh={() => {
            tap();
            newMix();
          }}
          tintColor={c.muted}
        />
      }
    >
      {next ? <ContinueCard item={next} position={positions[next.id] ?? 0} /> : null}

      {picks.length ? (
        <Section title={t('home.picks')} onMore={tasteList.length >= TASTE_MIN ? () => openList(TASTE_ID) : undefined}>
          <PickRow picks={picks} />
        </Section>
      ) : null}

      {cvs.length ? (
        <Section title={t('home.cvs')} onMore={() => router.push('/favourites')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.cvRow}>
            {cvs.map((f) => (
              <Pressable
                key={f.key}
                style={({ pressed }) => [s.cv, pressed && { backgroundColor: c.border }]}
                // One list page, like tapping the name on a work's page.
                onPress={() => router.push({ pathname: '/list', params: { url: f.url, title: f.label } })}
              >
                <Text style={[type.body, { fontWeight: '600' }]} numberOfLines={1}>
                  {f.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </Section>
      ) : null}

      {recent.length ? (
        <Section title={t('pl.recent')} onMore={() => openList(RECENT_ID)}>
          <ItemStrip items={recent} />
        </Section>
      ) : null}

      {later.length ? (
        <Section title={t('pl.later')} onMore={() => openList(LATER_ID)}>
          <ItemStrip items={later} />
        </Section>
      ) : null}

      {!next && !cvs.length && !picks.length && !recent.length && !later.length ? (
        <View style={s.empty}>
          <Text style={s.emptyText}>{t('home.empty')}</Text>
          <Pressable style={s.emptyBtn} onPress={() => router.navigate('/browse')}>
            <Text style={s.emptyBtnText}>{t('home.toBrowse')}</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

function Section({ title, onMore, children }: { title: string; onMore?: () => void; children: ReactNode }) {
  return (
    <View>
      <Pressable style={s.head} onPress={onMore} disabled={!onMore} hitSlop={6}>
        <Text style={type.title}>{title}</Text>
        {onMore ? <Icon name="chevron" size={14} color={c.muted} weight="bold" /> : null}
      </Pressable>
      {children}
    </View>
  );
}

/** A site work opens its page; a direct link has only the player. */
function Opener({ item, children }: { item: Item; children: ReactElement<Opens & { zoom?: boolean }> }) {
  if (!isCatalogPage(item.url)) return cloneElement(children, { onPress: () => openPlayer(item.id) });
  return (
    <WorkLink url={item.url} title={item.title} thumb={item.thumb}>
      {cloneElement(children, { zoom: true })}
    </WorkLink>
  );
}

const Zoomable = ({ zoom, style, children }: { zoom?: boolean; style: ViewStyle; children: ReactNode }) =>
  zoom ? <ZoomFrom style={style}>{children}</ZoomFrom> : <View style={style}>{children}</View>;

/** The last unfinished work, large: its cover, where it stopped, and Play. */
function ContinueCard({ item, position }: { item: Item; position: number }) {
  return (
    <Opener item={item}>
      <Continue item={item} position={position} />
    </Opener>
  );
}

function Continue({ item, position, onPress, zoom }: { item: Item; position: number; zoom?: boolean } & Opens) {
  const t = useT();
  const press = usePressScale(0.98);
  const imagesHidden = useStore(settings, (st) => st.thumbCensor >= 100);
  const [aspect, setAspect] = useState(THUMB_ASPECT);
  const progress = listenProgress(position, item.duration, item.chapters?.map((ch) => ch.start));
  return (
    <AnimatedPressable style={[s.cont, press.style]} {...press.touch} onPress={onPress} onLongPress={() => showFullTitle(item.title)}>
      {/* With images hidden (100 %) a big letter tile says nothing. The frame takes the cover's shape: never cropped. */}
      {imagesHidden ? null : (
        <Zoomable zoom={zoom} style={{ width: '100%', aspectRatio: aspect, borderRadius: radius + 6, overflow: 'hidden' }}>
          <Thumb
            uri={item.thumb}
            title={item.title}
            letterSize={72}
            style={s.contCover}
            {...press.touch}
            onPress={onPress}
            onAspect={(a) => setAspect(clampAspect(a))}
          />
        </Zoomable>
      )}
      <View style={s.contRow}>
        <View style={{ flex: 1 }}>
          <Text style={type.sub}>{t('home.continue')}</Text>
          <Text style={s.contTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={[type.sub, s.tabular]} numberOfLines={1}>
            {progress.label}
          </Text>
        </View>
        <Pressable
          style={({ pressed }) => [s.contPlay, pressed && { opacity: 0.7 }]}
          onPress={(event) => {
            tap();
            if (isCatalogPage(item.url) && !item.mediaUrl) onPress?.(event);
            else openPlayer(item.id);
          }}
          hitSlop={8}
          accessibilityLabel={t('mini.play')}
        >
          <Icon name="play" size={20} color={c.bg} />
        </Pressable>
      </View>
      {progress.fraction > 0 ? (
        <View style={s.track}>
          <View style={[s.fill, { width: `${progress.fraction * 100}%` }]} />
        </View>
      ) : null}
    </AnimatedPressable>
  );
}

function PickRow({ picks }: { picks: HomePick[] }) {
  const { width } = useWindowDimensions();
  const w = Math.min(320, Math.round(width * 0.74));
  const imagesHidden = useStore(settings, (st) => st.thumbCensor >= 100);
  return (
    <FlashList
      // A new mix starts from its first card.
      key={picks[0].key}
      horizontal
      data={picks}
      keyExtractor={(p) => p.key}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingLeft: pad, paddingRight: pad - GAP }}
      snapToInterval={w + GAP}
      decelerationRate="fast"
      extraData={imagesHidden}
      renderItem={({ item: p }) => (
        <WorkLink url={p.url} title={p.title} thumb={p.thumb}>
          <PickCard pick={p} width={w} imagesHidden={imagesHidden} />
        </WorkLink>
      )}
    />
  );
}

function PickCard({ pick, width, imagesHidden, onPress }: { pick: HomePick; width: number; imagesHidden: boolean } & Opens) {
  const t = useT();
  const press = usePressScale(0.97);
  return (
    <AnimatedPressable style={[{ marginRight: GAP }, press.style]} {...press.touch} onPress={onPress} onLongPress={() => showFullTitle(pick.title)}>
      <ZoomFrom style={[s.pick, { width }]}>
        {/* With images hidden (100 %) a big letter tile says nothing: the title takes the space. */}
        {imagesHidden ? null : <Thumb uri={pick.thumb} title={pick.title} style={s.pickThumb} {...press.touch} onPress={onPress} />}
        <View style={[s.pickText, imagesHidden && { height: 168 }]}>
          <Text style={type.sub}>{t(WHY[pick.kind])}</Text>
          <Text style={imagesHidden ? s.pickTitleBig : s.pickTitle} numberOfLines={imagesHidden ? 4 : 2}>
            {pick.title}
          </Text>
        </View>
      </ZoomFrom>
    </AnimatedPressable>
  );
}

function ItemStrip({ items }: { items: Item[] }) {
  return (
    <FlashList
      horizontal
      data={items}
      keyExtractor={(i) => i.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingLeft: pad, paddingRight: pad - GAP }}
      renderItem={({ item }) => (
        <Opener item={item}>
          <SmallCard item={item} />
        </Opener>
      )}
    />
  );
}

function SmallCard({ item, onPress, zoom }: { item: Item; zoom?: boolean } & Opens) {
  const press = usePressScale();
  return (
    <AnimatedPressable style={[s.small, press.style]} {...press.touch} onPress={onPress} onLongPress={() => showFullTitle(item.title)}>
      <Zoomable zoom={zoom} style={s.smallThumb}>
        <Thumb uri={item.thumb} title={item.title} style={s.cover} {...press.touch} onPress={onPress} />
      </Zoomable>
      <Text style={[type.card, { marginTop: 8 }]} numberOfLines={1}>
        {item.title}
      </Text>
      <Text style={[type.sub, { marginTop: 2 }]} numberOfLines={1}>
        {item.artist ?? ' '}
      </Text>
    </AnimatedPressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: pad, marginBottom: 12, alignSelf: 'flex-start' },
  cont: { marginHorizontal: pad },
  contCover: { width: '100%', height: '100%', borderRadius: radius + 6 },
  contRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 12 },
  contTitle: { ...type.section, lineHeight: 24, marginTop: 2, marginBottom: 4 },
  contPlay: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.text, alignItems: 'center', justifyContent: 'center' },
  track: { height: 3, borderRadius: 2, backgroundColor: c.border, marginTop: 12, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: c.accent },
  pick: { ...outline, borderRadius: radius + 4, backgroundColor: c.surface, overflow: 'hidden' },
  pickThumb: { width: '100%', aspectRatio: THUMB_ASPECT },
  pickText: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14, height: 88, justifyContent: 'flex-start', gap: 4 },
  pickTitle: { color: c.text, fontSize: 15, fontWeight: '600', lineHeight: 21 },
  pickTitleBig: { color: c.text, fontSize: 20, fontWeight: '700', lineHeight: 27 },
  cvRow: { paddingHorizontal: pad, gap: 8 },
  cv: { height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: c.raised, justifyContent: 'center', maxWidth: 220 },
  small: { width: SMALL_W, marginRight: GAP },
  smallThumb: { width: SMALL_W, aspectRatio: THUMB_ASPECT, borderRadius: coverRadius, overflow: 'hidden' },
  cover: { width: '100%', height: '100%', borderRadius: coverRadius },
  empty: { alignItems: 'center', paddingHorizontal: pad * 2, paddingTop: 96, gap: 20 },
  emptyText: { color: c.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  emptyBtn: { backgroundColor: c.text, borderRadius: radius, height: 46, paddingHorizontal: 28, justifyContent: 'center' },
  emptyBtnText: { color: c.bg, fontSize: 15, fontWeight: '600' },
});
