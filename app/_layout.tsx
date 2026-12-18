import { type ErrorBoundaryProps, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullTitleHost } from '../src/components/FullTitle';
import { GlowScreen } from '../src/components/Glow';
import { MiniPlayer } from '../src/components/MiniPlayer';
import { usePlayer } from '../src/player/state';
import { net } from '../src/net';
import { setupPlayer } from '../src/player/setup';
import { siteNet } from '../src/site';
import { SiteWebView } from '../src/site/SiteWebView';
import { ensurePlaylists, library } from '../src/store/library';
import { settings } from '../src/store/settings';
import { tags } from '../src/store/tags';
import { loadFavourites } from '../src/store/favourites';
import { loadTaste } from '../src/store/taste';
import { loadStats } from '../src/store/stats';
import { loadHome } from '../src/store/home';
import { forgetAdMediaLinks, learnFromSavedPages, purgeOldSavedPages } from '../src/store/catalog';
import { c, radius } from '../src/theme';
import { useT } from '../src/i18n';

/**
 * A render error anywhere shows this instead of closing the app (release builds have no red box).
 * "Try again" re-renders; nothing is fetched or retried by itself.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const t = useT();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 24, paddingTop: 96, gap: 16 }}>
      <Text style={{ color: c.text, fontSize: 20, fontWeight: '600' }}>{t('crash.title')}</Text>
      <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20 }} selectable>
        {error.message}
      </Text>
      <Pressable
        onPress={() => void retry()}
        style={{ backgroundColor: c.raised, borderRadius: radius, height: 46, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={{ color: c.text, fontSize: 15 }}>{t('crash.retry')}</Text>
      </Pressable>
    </ScrollView>
  );
}

/**
 * Pushed screens that show the mini player at the bottom (the tabs have their own, above the tab
 * bar; the player screen is the full player, so not there).
 */
const MINI_ON = new Set(['item', 'list', 'favourites', 'playlist', 'stats']);

/**
 * The screen plus a mini player under it. Part of the screen itself (the stack's `screenLayout`),
 * so it slides in and out with its screen: never two mini players at once during a transition.
 */
function WithMiniPlayer({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const hasTrack = usePlayer((s) => s.itemId != null);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>{children}</View>
      {hasTrack ? (
        <View style={{ paddingTop: 4, paddingHorizontal: 8, paddingBottom: Math.max(8, insets.bottom) }}>
          <MiniPlayer />
        </View>
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  const t = useT();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Persisted rate-limit state (both clients) must be loaded before any request can be made.
    // Library fix-ups run only once the library itself has loaded (never on a half-loaded state,
    // which would be written back over the saved library).
    const libraryReady = library
      .load()
      // The old single Library list becomes "Listen later" (first run of this build only).
      .then(() => ensurePlaylists())
      .then(() => forgetAdMediaLinks());
    // Favourites and taste repair themselves; a failure there must not hold up the app.
    const extras = Promise.all([loadFavourites(), loadTaste(), loadStats(), loadHome()]).catch((e) => console.warn('startup extras', e));
    Promise.all([settings.load(), libraryReady, tags.load(), extras, net.ready, siteNet.ready, setupPlayer()])
      .catch((e) => console.warn('startup', e))
      // After the page cache has loaded: drop pages saved by a build that read them wrongly (once).
      .then(() => purgeOldSavedPages())
      .finally(() => {
        setReady(true);
        // In the background once the app is up: zero requests, one work at a time (D64).
        learnFromSavedPages().catch((e) => console.warn('taste backfill', e));
      });
  }, []);

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center' }}>
        <ActivityIndicator color={c.muted} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.glow },
          headerTintColor: c.text,
          headerTitleStyle: { color: c.text },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
        }}
        screenLayout={({ route, children }) =>
          // The tabs draw their own glow, one per tab.
          route.name === '(tabs)' ? (
            children
          ) : (
            <GlowScreen>{MINI_ON.has(route.name) ? <WithMiniPlayer>{children}</WithMiniPlayer> : children}</GlowScreen>
          )
        }
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('back') }} />
        <Stack.Screen name="item" options={{ title: '' }} />
        <Stack.Screen name="list" options={{ title: '' }} />
        <Stack.Screen name="favourites" options={{ title: t('fav.title') }} />
        <Stack.Screen name="playlist" options={{ title: '' }} />
        <Stack.Screen name="stats" options={{ title: '' }} />
        {/* Slides up and is dragged down to close. Only from the cover's area, so the scrubber and
            buttons below keep their touches. Not a native modal: pop-ups and sheets open from the root. */}
        <Stack.Screen
          name="player/[id]"
          options={{
            title: '',
            animation: 'slide_from_bottom',
            gestureDirection: 'vertical',
            gestureResponseDistance: { bottom: 400 },
            headerBackVisible: false,
          }}
        />
      </Stack>
      <FullTitleHost />
      {/* One in-app browser for the whole app: hidden unless a Cloudflare check is showing. */}
      <SiteWebView />
    </View>
  );
}
