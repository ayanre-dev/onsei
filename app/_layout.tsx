import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { net } from '../src/net';
import { setupPlayer } from '../src/player/setup';
import { siteNet } from '../src/site';
import { SiteWebView } from '../src/site/SiteWebView';
import { library } from '../src/store/library';
import { settings } from '../src/store/settings';
import { c } from '../src/theme';

export default function RootLayout() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Persisted rate-limit state (both clients) must be loaded before any request can be made.
    Promise.all([settings.load(), library.load(), net.ready, siteNet.ready, setupPlayer()])
      .catch((e) => console.warn('startup', e))
      .finally(() => setReady(true));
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
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.text,
          headerTitleStyle: { color: c.text },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Back' }} />
        <Stack.Screen name="item" options={{ title: '' }} />
        <Stack.Screen name="player/[id]" options={{ title: '' }} />
      </Stack>
      {/* One in-app browser for the whole app: hidden unless a Cloudflare check is showing. */}
      <SiteWebView />
    </View>
  );
}
