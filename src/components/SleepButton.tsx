// Player's sleep-timer button: shows the countdown while set; tap for the options sheet.

import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cancelSleep, startSleepChapter, startSleepMinutes, useSleep } from '../player/sleep';
import { fmtCountdown } from '../player/sleepMath';
import { c, pad, radius } from '../theme';
import { t, useT } from '../i18n';

const MINUTES = [15, 30, 45, 60, 90, 120];

export function sleepLabel(s: { mode: string; remaining: number | null }): string | null {
  if (s.mode === 'off') return null;
  if (s.mode === 'chapter')
    return s.remaining != null ? t('sleep.atChapterIn', { time: fmtCountdown(s.remaining) }) : t('sleep.atChapter');
  return s.remaining != null ? t('sleep.in', { time: fmtCountdown(s.remaining) }) : t('sleep.on');
}

export function SleepButton({ hasChapters, disabled }: { hasChapters: boolean; disabled?: boolean }) {
  const sleep = useSleep();
  const [open, setOpen] = useState(false);
  useT();
  const insets = useSafeAreaInsets();
  const label = sleepLabel(sleep);

  const pick = (fn: () => void) => {
    fn();
    setOpen(false);
  };

  return (
    <>
      <Pressable
        style={[s.button, sleep.mode !== 'off' && s.buttonOn, disabled && { opacity: 0.4 }]}
        onPress={() => setOpen(true)}
        disabled={disabled}
        accessibilityLabel={t('sleep.title')}
      >
        <Text style={[s.buttonText, sleep.mode !== 'off' && { color: c.bg }]}>{label ?? t('sleep.title')}</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + pad }]}>
          <Text style={s.sheetTitle}>{t('sleep.title')}</Text>
          <Text style={s.sheetHint}>{t('sleep.hint')}</Text>
          <View style={s.grid}>
            {MINUTES.map((m) => (
              <Pressable key={m} style={s.option} onPress={() => pick(() => startSleepMinutes(m))}>
                <Text style={s.optionText}>{m < 60 ? t('sleep.min', { n: m }) : t('sleep.h', { n: m / 60 })}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable style={[s.option, s.wide]} onPress={() => pick(() => void startSleepChapter())}>
            <Text style={s.optionText}>{hasChapters ? t('sleep.chapterEnd') : t('sleep.trackEnd')}</Text>
          </Pressable>
          {sleep.mode !== 'off' ? (
            <Pressable style={[s.option, s.wide, s.off]} onPress={() => pick(cancelSleep)}>
              <Text style={s.optionText}>{t('sleep.off')}</Text>
            </Pressable>
          ) : null}
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  button: {
    alignSelf: 'center',
    marginTop: 18,
    paddingHorizontal: 16,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonOn: { backgroundColor: c.text, borderColor: c.text },
  buttonText: { color: c.text, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { backgroundColor: c.surface, padding: pad, borderTopLeftRadius: 16, borderTopRightRadius: 16, gap: 10 },
  sheetTitle: { color: c.text, fontSize: 17, fontWeight: '600' },
  sheetHint: { color: c.muted, fontSize: 13, marginBottom: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: {
    width: '31%',
    flexGrow: 1,
    height: 46,
    borderRadius: radius,
    backgroundColor: c.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wide: { width: '100%' },
  off: { backgroundColor: c.border },
  optionText: { color: c.text, fontSize: 15 },
});
