import Slider from '@react-native-community/slider';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { net } from '../../src/net';
import { DEFAULT_POLICY, MIN_USER_BUDGET } from '../../src/net/defaults';
import type { LogEntry } from '../../src/net/log';
import { siteNet } from '../../src/site';
import { clearSavedPages } from '../../src/store/catalog';
import { useStore } from '../../src/store/createStore';
import { settings } from '../../src/store/settings';
import { c, pad, radius } from '../../src/theme';

export default function Settings() {
  const allowCellular = useStore(settings, (s) => s.allowCellular);
  const budget = useStore(settings, (s) => s.dailyBudget);
  const censor = useStore(settings, (s) => s.thumbCensor);
  // Value shown while the slider is being dragged; the setting is saved on release.
  const [dragging, setDragging] = useState<number | null>(null);
  const draft = dragging ?? censor;
  const allLogs = () => [...net.log.all(), ...siteNet.log.all()].sort((a, b) => b.at - a.at);
  const [log, setLog] = useState<LogEntry[]>(allLogs);
  const [, tick] = useState(0);

  useEffect(() => {
    const a = net.log.subscribe(() => setLog(allLogs()));
    const b = siteNet.log.subscribe(() => setLog(allLogs()));
    return () => {
      a();
      b();
    };
  }, []);
  useEffect(() => {
    const a = net.subscribe(() => tick((n) => n + 1));
    const b = siteNet.subscribe(() => tick((n) => n + 1));
    return () => {
      a();
      b();
    };
  }, []);

  const blocked = [...net.backoff.openHosts(), ...siteNet.backoff.openHosts()];
  const setBudget = (n: number) =>
    settings.set({ dailyBudget: Math.max(MIN_USER_BUDGET, Math.min(DEFAULT_POLICY.dailyBudget, n)) });

  const resetBreakers = () =>
    Alert.alert(
      'Reset circuit breakers?',
      'Only do this if you are sure the server is fine again. Retrying a server that is limiting you can get you banned.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reset', style: 'destructive', onPress: () => {
            net.resetBreakers();
            siteNet.resetBreakers();
          } },
      ],
    );

  const clearPages = () =>
    Alert.alert(
      'Clear saved pages?',
      'Pages you opened are loaded from the site again the next time you open them, and are no longer readable offline until then. Your library is kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear', style: 'destructive', onPress: clearSavedPages },
      ],
    );

  const clearImages = () =>
    Alert.alert(
      'Clear image cache?',
      'Thumbnails and description images are downloaded again the next time they are shown. Saved pages and your library are kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => {
            void Image.clearMemoryCache();
            void Image.clearDiskCache();
          },
        },
      ],
    );

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: pad, gap: 24 }}>
      <View style={s.card}>
        <View style={s.row}>
          <Text style={s.label}>Stream on cellular</Text>
          <Switch
            value={allowCellular}
            onValueChange={(v) => settings.set({ allowCellular: v })}
            trackColor={{ false: c.border, true: c.muted }}
            thumbColor={c.text}
          />
        </View>
        <View style={[s.row, s.sep]}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Daily requests per site</Text>
            <Text style={s.hint}>Max {DEFAULT_POLICY.dailyBudget}, min {MIN_USER_BUDGET}</Text>
          </View>
          <View style={s.stepper}>
            <Pressable onPress={() => setBudget(budget - 20)} hitSlop={8}>
              <Text style={s.step}>−</Text>
            </Pressable>
            <Text style={s.value}>{budget}</Text>
            <Pressable onPress={() => setBudget(budget + 20)} hitSlop={8}>
              <Text style={s.step}>+</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <View style={s.card}>
        <View style={{ padding: 14 }}>
          <View style={[s.row, { padding: 0 }]}>
            <Text style={s.label}>Thumbnail censor</Text>
            <Text style={s.value}>{draft}%</Text>
          </View>
          <Text style={s.hint}>
            {draft === 0 ? 'Clear' : draft >= 100 ? 'Hidden: images are not downloaded' : 'Pixelated'} · long-press a
            thumbnail to peek
          </Text>
          <Slider
            style={{ marginTop: 8 }}
            minimumValue={0}
            maximumValue={100}
            step={1}
            value={censor}
            onValueChange={(v: number) => setDragging(Math.round(v))}
            onSlidingComplete={(v: number) => {
              settings.set({ thumbCensor: Math.round(v) });
              setDragging(null);
            }}
            minimumTrackTintColor={c.muted}
            maximumTrackTintColor={c.border}
            thumbTintColor={c.text}
          />
        </View>
      </View>

      <View style={s.card}>
        <Pressable style={s.row} onPress={clearImages}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Clear image cache</Text>
            <Text style={s.hint}>iOS also clears it by itself when storage runs low</Text>
          </View>
        </Pressable>
        <Pressable style={[s.row, { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth }]} onPress={clearPages}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Clear saved pages</Text>
            <Text style={s.hint}>If a page keeps showing an error, this makes the app load it fresh</Text>
          </View>
        </Pressable>
      </View>

      <View style={s.card}>
        <Text style={[s.label, { padding: 14 }]}>Paused sites</Text>
        {blocked.length === 0 ? (
          <Text style={[s.hint, { paddingHorizontal: 14, paddingBottom: 14 }]}>None</Text>
        ) : (
          blocked.map((b) => (
            <Text key={b.host} style={[s.hint, { paddingHorizontal: 14, paddingBottom: 8 }]}>
              {b.host} — until {new Date(b.until).toLocaleTimeString()}
            </Text>
          ))
        )}
        <Pressable style={[s.row, s.sep]} onPress={resetBreakers}>
          <Text style={s.danger}>Reset circuit breakers</Text>
        </Pressable>
      </View>

      {__DEV__ && (
        <View style={s.card}>
          <Text style={[s.label, { padding: 14 }]}>Network log</Text>
          {log.length === 0 && (
            <Text style={[s.hint, { paddingHorizontal: 14, paddingBottom: 14 }]}>No requests yet</Text>
          )}
          {log.slice(0, 50).map((e, i) => (
            <Text key={i} style={s.log} numberOfLines={1}>
              {new Date(e.at).toLocaleTimeString()} {String(e.status).padEnd(4)} {e.host}
              {e.method !== 'GET' ? ` ${e.method}` : ''} {e.path}
              {e.range ? ` [${e.range}]` : ''} {e.ms}ms #{e.attempt}
            </Text>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  card: {
    backgroundColor: c.surface,
    borderRadius: radius,
    borderColor: c.border,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14 },
  sep: { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth },
  label: { color: c.text, fontSize: 15 },
  hint: { color: c.muted, fontSize: 12, marginTop: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  step: { color: c.text, fontSize: 22, width: 20, textAlign: 'center' },
  value: { color: c.text, fontSize: 15, minWidth: 36, textAlign: 'center', fontVariant: ['tabular-nums'] },
  danger: { color: c.danger, fontSize: 15 },
  log: {
    color: c.muted,
    fontSize: 11,
    fontFamily: 'Menlo',
    paddingHorizontal: 14,
    paddingBottom: 6,
  },
});
