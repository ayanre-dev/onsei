import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { net } from '../src/net';
import { DEFAULT_POLICY, MIN_USER_BUDGET } from '../src/net/defaults';
import type { LogEntry } from '../src/net/log';
import { useStore } from '../src/store/createStore';
import { settings } from '../src/store/settings';
import { c, pad, radius } from '../src/theme';

export default function Settings() {
  const allowCellular = useStore(settings, (s) => s.allowCellular);
  const budget = useStore(settings, (s) => s.dailyBudget);
  const [log, setLog] = useState<LogEntry[]>(net.log.all());
  const [, tick] = useState(0);

  useEffect(() => net.log.subscribe(() => setLog(net.log.all())), []);
  useEffect(() => net.subscribe(() => tick((n) => n + 1)), []);

  const blocked = net.backoff.openHosts();
  const setBudget = (n: number) =>
    settings.set({ dailyBudget: Math.max(MIN_USER_BUDGET, Math.min(DEFAULT_POLICY.dailyBudget, n)) });

  const resetBreakers = () =>
    Alert.alert(
      'Reset circuit breakers?',
      'Only do this if you are sure the server is fine again. Retrying a server that is limiting you can get you banned.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reset', style: 'destructive', onPress: () => net.resetBreakers() },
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
