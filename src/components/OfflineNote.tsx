// "You're offline: this is the copy saved on <date>." Shown when a page came from the cache
// because there is no connection. Nothing is retried in the background.

import { StyleSheet, Text, View } from 'react-native';
import { c, radius } from '../theme';

export function ago(ms: number, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - ms) / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function OfflineNote({ savedAt }: { savedAt: number | undefined }) {
  if (savedAt == null) return null;
  return (
    <View style={s.box}>
      <Text style={s.text}>
        Offline. Showing the copy saved {savedAt > 0 ? ago(savedAt) : 'earlier'}.
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: c.raised, borderRadius: radius, paddingVertical: 8, paddingHorizontal: 12 },
  text: { color: c.muted, fontSize: 13 },
});
