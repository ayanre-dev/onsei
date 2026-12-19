import { DarkTheme, type ErrorBoundaryProps, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { FullTitleHost } from '../src/components/FullTitle';
import { PlayerPanel } from '../src/components/PlayerPanel';
import { net } from '../src/net';
import { setupPlayer } from '../src/player/setup';
import { siteNet } from '../src/site';
import { SiteWebView } from '../src/site/SiteWebView';
import { applyPendingBackup } from '../src/store/backup';
import { ensurePlaylists, library } from '../src/store/library';
import { settings } from '../src/store/settings';
import { tags } from '../src/store/tags';
import { loadFavourites } from '../src/store/favourites';
import { loadTaste } from '../src/store/taste';
import { loadStats } from '../src/store/stats';
import { loadHome } from '../src/store/home';
import { forgetAdMediaLinks, learnFromSavedPages, purgeOldSavedPages } from '../src/store/catalog';
import { c, radius } from '../src/theme';
import { t as translate, useT } from '../src/i18n';

const navigationTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: c.bg },
};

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

export default function RootLayout() {
  const t = useT();
  const [ready, setReady] = useState(false);
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      // Complete a confirmed restore before any store can read or overwrite imported data.
      const restored = await applyPendingBackup();
      if (!active) return;
      const libraryReady = library.load().then(() => {
        ensurePlaylists();
        forgetAdMediaLinks();
      });
      // Wait for persisted rate limits and for independent stores, even if one fails to load.
      const results = await Promise.allSettled([
        settings.load(), libraryReady, tags.load(), loadFavourites(), loadTaste(), loadStats(),
        loadHome(), net.ready, siteNet.ready, setupPlayer(),
      ]);
      for (const result of results) {
        if (result.status === 'rejected') console.warn('startup', result.reason);
      }
      await purgeOldSavedPages();
      if (!active) return;
      setReady(true);
      if (restored) Alert.alert(translate('backup.restored'));
      learnFromSavedPages().catch((e) => console.warn('taste backfill', e));
    })().catch((e) => {
      console.warn('backup restore', e);
      if (active) setRestoreFailed(true);
    });
    return () => { active = false; };
  }, [attempt]);

  if (restoreFailed) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: 24, gap: 16 }}>
        <Text style={{ color: c.text, fontSize: 16 }}>{t('backup.startupError')}</Text>
        <Pressable
          style={{ alignSelf: 'flex-start', paddingVertical: 8 }}
          onPress={() => {
            setRestoreFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          <Text style={{ color: c.accent, fontSize: 16 }}>{t('retry')}</Text>
        </Pressable>
      </View>
    );
  }

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center' }}>
        <ActivityIndicator color={c.muted} />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style="light" />
      <ThemeProvider value={navigationTheme}>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: c.bg },
            headerTintColor: c.text,
            headerTitleStyle: { color: c.text },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: c.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('back') }} />
          <Stack.Screen name="item" options={{ title: '' }} />
          <Stack.Screen name="list" options={{ title: '' }} />
          <Stack.Screen name="favourites" options={{ title: t('fav.title') }} />
          <Stack.Screen name="playlist" options={{ title: '' }} />
          <Stack.Screen name="stats" options={{ title: '' }} />
        </Stack>
      </ThemeProvider>
      {/* The one mini / full player, above every screen (D80). */}
      <PlayerPanel />
      <FullTitleHost />
      {/* One in-app browser for the whole app: hidden unless a Cloudflare check is showing. */}
      <SiteWebView />
    </GestureHandlerRootView>
  );
}
