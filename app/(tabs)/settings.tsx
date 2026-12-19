import Slider from '@react-native-community/slider';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { BackupSettings } from '../../src/components/BackupSettings';
import { Icon } from '../../src/components/Icon';
import { net } from '../../src/net';
import { DEFAULT_POLICY, MIN_USER_BUDGET } from '../../src/net/defaults';
import type { LogEntry } from '../../src/net/log';
import { siteNet } from '../../src/site';
import { clearSavedPages } from '../../src/store/catalog';
import { useBottomSpace } from '../../src/components/dock';
import { useStore } from '../../src/store/createStore';
import { favourites } from '../../src/store/favourites';
import { settings } from '../../src/store/settings';
import { resetTaste } from '../../src/store/taste';
import { resetStats } from '../../src/store/stats';
import { c, outline, pad, radius, type } from '../../src/theme';
import { locale, useT } from '../../src/i18n';

export default function Settings() {
  const bottom = useBottomSpace(true);
  const allowCellular = useStore(settings, (s) => s.allowCellular);
  const budget = useStore(settings, (s) => s.dailyBudget);
  const censor = useStore(settings, (s) => s.thumbCensor);
  const language = useStore(settings, (s) => s.language);
  const showTags = useStore(settings, (s) => s.showTags);
  const dimFinished = useStore(settings, (s) => s.dimFinished !== false);
  const favCount = useStore(favourites, (s) => s.list.length);
  const t = useT();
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

  const askResetTaste = () =>
    Alert.alert(t('alert.resetTaste'), t('alert.resetTasteBody'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('alert.resetTasteOk'), style: 'destructive', onPress: resetTaste },
    ]);

  const askResetStats = () =>
    Alert.alert(t('alert.resetStats'), t('alert.resetStatsBody'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('alert.resetTasteOk'), style: 'destructive', onPress: resetStats },
    ]);

  const resetBreakers = () =>
    Alert.alert(
      t('alert.reset'),
      t('alert.resetBody'),
      [
        { text: t('cancel'), style: 'cancel' },
        { text: t('alert.resetOk'), style: 'destructive', onPress: () => {
            net.resetBreakers();
            siteNet.resetBreakers();
          } },
      ],
    );

  const clearPages = () =>
    Alert.alert(
      t('alert.clearPages'),
      t('alert.clearPagesBody'),
      [
        { text: t('cancel'), style: 'cancel' },
        { text: t('alert.clearOk'), style: 'destructive', onPress: clearSavedPages },
      ],
    );

  const clearImages = () =>
    Alert.alert(
      t('alert.clearImages'),
      t('alert.clearImagesBody'),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('alert.clearOk'),
          style: 'destructive',
          onPress: () => {
            void Image.clearMemoryCache();
            void Image.clearDiskCache();
          },
        },
      ],
    );

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: pad, gap: 24, paddingBottom: bottom }}>
      <View style={s.card}>
        <View style={s.row}>
          <Text style={s.label}>{t('set.language')}</Text>
          <View style={s.segment}>
            {(['ja', 'en'] as const).map((l) => (
              <Pressable
                key={l}
                style={[s.segItem, language === l && s.segOn]}
                onPress={() => settings.set({ language: l })}
                hitSlop={4}
              >
                {/* Each language is named in itself, so it can be found from either. */}
                <Text style={[s.segText, language === l && s.segTextOn]}>{l === 'ja' ? '日本語' : 'English'}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>

      <View style={s.card}>
        <View style={s.row}>
          <Text style={s.label}>{t('set.cellular')}</Text>
          <Switch
            value={allowCellular}
            onValueChange={(v) => settings.set({ allowCellular: v })}
            trackColor={{ false: c.border, true: c.muted }}
            thumbColor={c.text}
          />
        </View>
        <View style={[s.row, s.sep]}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{t('set.budget')}</Text>
            <Text style={s.hint}>{t('set.budgetHint', { max: DEFAULT_POLICY.dailyBudget, min: MIN_USER_BUDGET })}</Text>
          </View>
          <View style={s.stepper}>
            <Pressable style={s.step} onPress={() => setBudget(budget - 20)} hitSlop={6}>
              <Icon name="minus" size={14} weight="bold" />
            </Pressable>
            <Text style={s.value}>{budget}</Text>
            <Pressable style={s.step} onPress={() => setBudget(budget + 20)} hitSlop={6}>
              <Icon name="plus" size={14} weight="bold" />
            </Pressable>
          </View>
        </View>
      </View>

      <View style={s.card}>
        <View style={{ padding: 14 }}>
          <View style={[s.row, { padding: 0 }]}>
            <Text style={s.label}>{t('set.censor')}</Text>
            <Text style={s.value}>{draft}%</Text>
          </View>
          <Text style={s.hint}>
            {draft === 0 ? t('set.censorClear') : draft >= 100 ? t('set.censorHidden') : t('set.censorMosaic')}
            {t('set.censorPeek')}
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
        <View style={[s.row, s.sep]}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={s.label}>{t('set.showTags')}</Text>
            <Text style={s.hint}>{t('set.showTagsHint')}</Text>
          </View>
          <Switch
            value={showTags}
            onValueChange={(v) => settings.set({ showTags: v })}
            trackColor={{ false: c.border, true: c.muted }}
            thumbColor={c.text}
          />
        </View>
        <View style={[s.row, s.sep]}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={s.label}>{t('set.dimFinished')}</Text>
            <Text style={s.hint}>{t('set.dimFinishedHint')}</Text>
          </View>
          <Switch
            value={dimFinished}
            onValueChange={(v) => settings.set({ dimFinished: v })}
            trackColor={{ false: c.border, true: c.muted }}
            thumbColor={c.text}
          />
        </View>
      </View>

      <View style={s.card}>
        <Pressable style={s.row} onPress={() => router.push('/favourites')}>
          <Text style={s.label}>{t('set.favourites')}</Text>
          <View style={s.trailing}>
            {favCount ? <Text style={type.sub}>{t('fav.count', { n: favCount })}</Text> : null}
            <Icon name="chevron" size={13} color={c.muted} weight="semibold" />
          </View>
        </Pressable>
        <Pressable style={[s.row, s.sep]} onPress={askResetTaste}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{t('set.resetTaste')}</Text>
            <Text style={s.hint}>{t('set.resetTasteHint')}</Text>
          </View>
        </Pressable>
        <Pressable style={[s.row, s.sep]} onPress={askResetStats}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{t('set.resetStats')}</Text>
            <Text style={s.hint}>{t('set.resetStatsHint')}</Text>
          </View>
        </Pressable>
      </View>

      <BackupSettings />

      <View style={s.card}>
        <Pressable style={s.row} onPress={clearImages}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{t('set.clearImages')}</Text>
            <Text style={s.hint}>{t('set.clearImagesHint')}</Text>
          </View>
        </Pressable>
        <Pressable style={[s.row, s.sep]} onPress={clearPages}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{t('set.clearPages')}</Text>
            <Text style={s.hint}>{t('set.clearPagesHint')}</Text>
          </View>
        </Pressable>
      </View>

      <View style={s.card}>
        <Text style={[s.label, { padding: 14 }]}>{t('set.paused')}</Text>
        {blocked.length === 0 ? (
          <Text style={[s.hint, { paddingHorizontal: 14, paddingBottom: 14 }]}>{t('set.none')}</Text>
        ) : (
          blocked.map((b) => (
            <Text key={b.host} style={[s.hint, { paddingHorizontal: 14, paddingBottom: 8 }]}>
              {t('set.pausedUntil', { host: b.host, time: new Date(b.until).toLocaleTimeString(locale()) })}
            </Text>
          ))
        )}
        <Pressable style={[s.row, s.sep]} onPress={resetBreakers}>
          <Text style={s.danger}>{t('set.resetBreakers')}</Text>
        </Pressable>
      </View>

      {__DEV__ && (
        <View style={s.card}>
          <Text style={[s.label, { padding: 14 }]}>{t('set.networkLog')}</Text>
          {log.length === 0 && (
            <Text style={[s.hint, { paddingHorizontal: 14, paddingBottom: 14 }]}>{t('set.noRequests')}</Text>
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
  screen: { flex: 1 },
  card: {
    ...outline,
    backgroundColor: c.surface,
    borderRadius: radius,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14 },
  sep: { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth },
  label: { color: c.text, fontSize: 15 },
  hint: { color: c.muted, fontSize: 12, marginTop: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  step: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center' },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  value: { color: c.text, fontSize: 15, minWidth: 36, textAlign: 'center', fontVariant: ['tabular-nums'] },
  danger: { color: c.danger, fontSize: 15 },
  segment: { flexDirection: 'row', borderRadius: 10, backgroundColor: c.raised, overflow: 'hidden' },
  segItem: { paddingHorizontal: 14, paddingVertical: 6 },
  segOn: { backgroundColor: c.text },
  segText: { color: c.muted, fontSize: 14 },
  segTextOn: { color: c.bg, fontWeight: '600' },
  log: {
    color: c.muted,
    fontSize: 11,
    fontFamily: 'Menlo',
    paddingHorizontal: 14,
    paddingBottom: 6,
  },
});
