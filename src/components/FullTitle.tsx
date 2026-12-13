// Long-press a title anywhere it is cut short → this shows the whole name (selectable, so it can
// be copied). One popup for the whole app, mounted in the root layout. No requests.

import { useSyncExternalStore } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { c, pad, radius } from '../theme';
import { useT } from '../i18n';
import { press } from '../haptics';

let current: string | null = null;
const listeners = new Set<() => void>();
const set = (v: string | null) => {
  current = v;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function showFullTitle(title: string): void {
  if (!title.trim()) return;
  press();
  set(title);
}

export function FullTitleHost() {
  const title = useSyncExternalStore(subscribe, () => current);
  const t = useT();
  const close = () => set(null);
  return (
    <Modal visible={title != null} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={s.backdrop} onPress={close} accessibilityLabel={t('close')}>
        {/* Inner Pressable swallows taps so selecting text doesn't close the popup. */}
        <Pressable style={s.card} onPress={() => {}}>
          <ScrollView style={{ maxHeight: 360 }}>
            <Text style={s.text} selectable>
              {title}
            </Text>
          </ScrollView>
          <Pressable style={s.button} onPress={close}>
            <Text style={s.buttonText}>{t('close')}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: pad * 1.5 },
  card: { backgroundColor: c.surface, borderRadius: radius, padding: pad, gap: 14 },
  text: { color: c.text, fontSize: 17, lineHeight: 24 },
  button: { alignSelf: 'flex-end', paddingHorizontal: 16, height: 36, justifyContent: 'center', borderRadius: 18, borderColor: c.border, borderWidth: 1 },
  buttonText: { color: c.text, fontSize: 14, fontWeight: '600' },
});
