// The player's "…" sheet: the sleep timer, and the work's own page. Also the sleep label the mini
// player and the player show while a timer is set.

import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cancelSleep, startSleepChapter, startSleepMinutes, useSleep } from '../player/sleep';
import { usePlayer } from '../player/state';
import { fmtCountdown } from '../player/sleepMath';
import { c, pad, radius, sheet, type } from '../theme';
import { t, useT } from '../i18n';
import { Icon } from './Icon';

const MINUTES = [15, 30, 45, 60, 90, 120];

export function sleepLabel(s: { mode: string; remaining: number | null }): string | null {
  if (s.mode === 'off') return null;
  if (s.mode === 'chapter')
    return s.remaining != null ? t('sleep.atChapterIn', { time: fmtCountdown(s.remaining) }) : t('sleep.atChapter');
  return s.remaining != null ? t('sleep.in', { time: fmtCountdown(s.remaining) }) : t('sleep.on');
}

export function PlayerMenu({
  visible,
  onClose,
  onOpenWork,
}: {
  visible: boolean;
  onClose: () => void;
  /** Missing for a direct audio link: it has no page. */
  onOpenWork?: () => void;
}) {
  const sleep = useSleep();
  const hasChapters = usePlayer((s) => s.chapters.length > 1);
  const canSleep = usePlayer((s) => s.error == null);
  useT();
  const insets = useSafeAreaInsets();
  const pick = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={sheet.backdrop} onPress={onClose} accessibilityLabel={t('close')} />
      <View style={[sheet.panel, s.panel, { paddingBottom: insets.bottom + pad }]}>
        {onOpenWork ? (
          <Pressable style={({ pressed }) => [s.row, pressed && { backgroundColor: c.border }]} onPress={() => pick(onOpenWork)}>
            <Icon name="work" size={19} />
            <Text style={[type.body, { flex: 1 }]}>{t('player.openWork')}</Text>
            <Icon name="chevron" size={13} color={c.muted} weight="semibold" />
          </Pressable>
        ) : null}

        <View style={!canSleep && { opacity: 0.35 }} pointerEvents={canSleep ? 'auto' : 'none'}>
          <Text style={[type.section, { marginTop: onOpenWork ? 12 : 0 }]}>{t('sleep.title')}</Text>
          <Text style={[type.sub, { marginTop: 2, marginBottom: 12 }]}>{sleepLabel(sleep) ?? t('sleep.hint')}</Text>
          <View style={s.grid}>
            {MINUTES.map((m) => (
              <Pressable key={m} style={s.option} onPress={() => pick(() => startSleepMinutes(m))}>
                <Text style={type.body}>{m < 60 ? t('sleep.min', { n: m }) : t('sleep.h', { n: m / 60 })}</Text>
              </Pressable>
            ))}
            <Pressable style={[s.option, s.wide]} onPress={() => pick(() => void startSleepChapter())}>
              <Text style={type.body}>{hasChapters ? t('sleep.chapterEnd') : t('sleep.trackEnd')}</Text>
            </Pressable>
            {sleep.mode !== 'off' ? (
              <Pressable style={[s.option, s.wide, { backgroundColor: c.text }]} onPress={() => pick(cancelSleep)}>
                <Text style={[type.body, { color: c.bg, fontWeight: '600' }]}>{t('sleep.off')}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  panel: { padding: pad, paddingTop: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 50, paddingHorizontal: 14, borderRadius: radius, backgroundColor: c.raised },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: { width: '31%', flexGrow: 1, height: 46, borderRadius: radius, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center' },
  wide: { width: '100%' },
});
