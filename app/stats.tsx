// Listening stats (D70): totals, a daily bar chart (7 or 30 days), finished works and the most
// listened works, voice actors, circles and tags. Read-only, from the phone; no requests.

import { Stack } from 'expo-router';
import { type Opens, WorkLink, ZoomFrom } from '../src/components/WorkLink';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { showFullTitle } from '../src/components/FullTitle';
import { Thumb } from '../src/components/Thumb';
import { useBottomSpace } from '../src/components/dock';
import { useStore } from '../src/store/createStore';
import { isCatalogPage } from '../src/store/catalog';
import { stats } from '../src/store/stats';
import { type Totals, fmtDuration, lastDays, summary, topTraits, topWorks } from '../src/store/statsMath';
import { c, outline, pad, radius, type } from '../src/theme';
import { getLang, locale, useT } from '../src/i18n';

const CHART_HEIGHT = 120;

export default function StatsScreen() {
  const bottom = useBottomSpace(false);
  const state = useStore(stats, (s) => s);
  const t = useT();
  const lang = getLang();
  const [range, setRange] = useState<7 | 30>(7);
  const [picked, setPicked] = useState<number | null>(null);
  // When the screen opened (it's reopened to see a new day).
  const [now] = useState(() => Date.now());
  const sum = summary(state, now);
  const days = lastDays(state, range, now);
  const dur = (sec: number) => fmtDuration(sec, lang);

  const max = Math.max(60, ...days.map((d) => d.sec));
  const shown = picked != null && days[picked] ? days[picked] : null;
  const dayLabel = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale(), { month: 'short', day: 'numeric', weekday: 'short' });
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: pad, paddingBottom: bottom, gap: 16 }}>
      <Stack.Screen options={{ title: t('stats.title') }} />

      <View style={s.tiles}>
        {(
          [
            ['stats.today', sum.today],
            ['stats.week', sum.week],
            ['stats.month', sum.month],
            ['stats.all', sum.all],
          ] as const
        ).map(([key, sec]) => (
          <View key={key} style={s.tile}>
            <Text style={s.tileLabel}>{t(key)}</Text>
            <Text style={s.tileValue}>{dur(sec)}</Text>
          </View>
        ))}
      </View>

      {state.earlier.sec > 0 ? <Text style={s.hint}>{t('stats.earlier', { time: dur(state.earlier.sec) })}</Text> : null}

      <View style={s.card}>
        <View style={s.rangeRow}>
          <Text style={s.chartValue}>{shown ? `${dayLabel(shown.day)} · ${dur(shown.sec)}` : t('stats.tapBar')}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {([7, 30] as const).map((n) => (
              <Pressable
                key={n}
                onPress={() => {
                  setRange(n);
                  setPicked(null);
                }}
                style={[s.chip, range === n && s.chipOn]}
              >
                <Text style={[s.chipText, range === n && { color: c.bg }]}>{n === 7 ? t('stats.days7') : t('stats.days30')}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        {/* One series, so no legend; thin bars with a 2 px gap, the tapped day stands out. */}
        <View style={s.chart} accessibilityLabel={days.map((d) => `${d.day} ${dur(d.sec)}`).join(', ')}>
          {days.map((d, i) => {
            const h = d.sec > 0 ? Math.max(3, (d.sec / max) * CHART_HEIGHT) : 1;
            const on = picked === i;
            return (
              <Pressable key={d.day} style={s.barSlot} onPress={() => setPicked(on ? null : i)} hitSlop={{ top: 8, bottom: 8 }}>
                <View
                  style={[
                    s.bar,
                    { height: h, backgroundColor: d.sec > 0 ? (on || picked == null ? c.accent : c.faint) : c.border },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
        <View style={s.axis}>
          <Text style={s.axisText}>{dayLabel(days[0].day)}</Text>
          <Text style={s.axisText}>{t('stats.today')}</Text>
        </View>
      </View>

      <View style={s.card}>
        <Text style={s.section}>{t('stats.finished')}</Text>
        <Text style={s.body}>{t('stats.finishedLine', { month: sum.finishedMonth, all: sum.finishedAll })}</Text>
      </View>

      <View style={s.card}>
        <Text style={s.section}>{t('stats.topWorks')}</Text>
        {topWorks(state, 10).length === 0 ? <Text style={s.empty}>{t('stats.none')}</Text> : null}
        {topWorks(state, 10).map((w, i) =>
          isCatalogPage(w.url) ? (
            <WorkLink key={w.url} url={w.url} title={w.title} thumb={w.thumb}>
              <TopWork rank={i + 1} title={w.title} thumb={w.thumb} time={dur(w.sec)} zoom />
            </WorkLink>
          ) : (
            <TopWork key={w.url} rank={i + 1} title={w.title} thumb={w.thumb} time={dur(w.sec)} />
          ),
        )}
      </View>

      <TopList title={t('stats.topCvs')} rows={topTraits(state, 'cv', 5)} dur={dur} empty={t('stats.none')} />
      <TopList title={t('stats.topCircles')} rows={topTraits(state, 'circle', 5)} dur={dur} empty={t('stats.none')} />
      <TopList title={t('stats.topTags')} rows={topTraits(state, 'tag', 8)} dur={dur} empty={t('stats.none')} />

      <Text style={s.hint}>{t('stats.hint')}</Text>
    </ScrollView>
  );
}

function TopWork({ rank, title, thumb, time, zoom, onPress }: { rank: number; title: string; thumb?: string; time: string; zoom?: boolean } & Opens) {
  const cover = <Thumb uri={thumb} title={title || '?'} style={s.cover} onPress={onPress} />;
  return (
    <Pressable style={s.workRow} onPress={onPress} onLongPress={() => showFullTitle(title)}>
      <Text style={s.rank}>{rank}</Text>
      {zoom ? <ZoomFrom style={s.thumb}>{cover}</ZoomFrom> : <View style={s.thumb}>{cover}</View>}
      <Text style={s.workTitle} numberOfLines={2}>
        {title}
      </Text>
      <Text style={s.time}>{time}</Text>
    </Pressable>
  );
}

function TopList({ title, rows, dur, empty }: { title: string; rows: Totals[]; dur: (sec: number) => string; empty: string }) {
  const top = rows[0]?.sec ?? 1;
  return (
    <View style={s.card}>
      <Text style={s.section}>{title}</Text>
      {rows.length === 0 ? <Text style={s.empty}>{empty}</Text> : null}
      {rows.map((r, i) => (
        <Pressable key={`${r.label}-${i}`} style={s.traitRow} onLongPress={() => showFullTitle(r.label)}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
            <Text style={s.traitLabel} numberOfLines={1}>
              {r.label}
            </Text>
            <Text style={s.time}>{dur(r.sec)}</Text>
          </View>
          <View style={s.track}>
            <View style={[s.fill, { width: `${Math.max(2, (r.sec / top) * 100)}%` }]} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { ...outline, flexBasis: '47%', flexGrow: 1, backgroundColor: c.surface, borderRadius: radius, padding: 14, gap: 4 },
  tileLabel: { color: c.muted, fontSize: 12 },
  tileValue: { ...type.title, fontVariant: ['tabular-nums'] },
  card: { ...outline, backgroundColor: c.surface, borderRadius: radius, padding: 14, gap: 10 },
  rangeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  chartValue: { color: c.muted, fontSize: 13, flex: 1 },
  chip: { paddingHorizontal: 12, height: 28, borderRadius: 14, backgroundColor: c.raised, justifyContent: 'center' },
  chipOn: { backgroundColor: c.text },
  chipText: { color: c.text, fontSize: 12, fontWeight: '600' },
  chart: { height: CHART_HEIGHT, flexDirection: 'row', alignItems: 'flex-end', borderBottomColor: c.border, borderBottomWidth: StyleSheet.hairlineWidth },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end', paddingHorizontal: 1 },
  bar: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  axisText: { color: c.faint, fontSize: 11 },
  section: type.section,
  body: { color: c.muted, fontSize: 14 },
  empty: { color: c.faint, fontSize: 13 },
  workRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10 },
  rank: { color: c.faint, width: 18, fontVariant: ['tabular-nums'] },
  thumb: { width: 72, height: 54, borderRadius: 10, overflow: 'hidden' },
  cover: { width: '100%', height: '100%', borderRadius: 10 },
  workTitle: { color: c.text, fontSize: 14, flex: 1 },
  time: { color: c.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  traitRow: { gap: 6 },
  traitLabel: { color: c.text, fontSize: 14, flexShrink: 1 },
  track: { height: 4, borderRadius: 2, backgroundColor: c.border, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: c.accent },
  hint: { color: c.faint, fontSize: 12, lineHeight: 18 },
});
