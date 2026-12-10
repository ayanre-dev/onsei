// "You're offline: this is the copy saved on <date>." Shown when a page came from the cache
// because there is no connection. Nothing is retried in the background.

import { StyleSheet, Text, View } from 'react-native';
import { c, radius } from '../theme';
import { t, useT } from '../i18n';

export function ago(ms: number, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - ms) / 60_000));
  if (min < 1) return t('ago.now');
  if (min < 60) return t('ago.min', { n: min });
  const h = Math.round(min / 60);
  if (h < 48) return t('ago.h', { n: h });
  return t('ago.days', { n: Math.round(h / 24) });
}

export function OfflineNote({ savedAt }: { savedAt: number | undefined }) {
  useT();
  if (savedAt == null) return null;
  return (
    <View style={s.box}>
      <Text style={s.text}>
        {t('off.note', { ago: savedAt > 0 ? ago(savedAt) : t('off.earlier') })}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: c.raised, borderRadius: radius, paddingVertical: 8, paddingHorizontal: 12 },
  text: { color: c.muted, fontSize: 13 },
});
