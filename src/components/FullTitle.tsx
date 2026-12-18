// Long-press a title anywhere it is cut short → this shows the whole name (selectable, so it can
// be copied). Mounted in the root layout, and again inside any sheet that has long titles: iOS can't
// show a popup over a sheet unless the popup belongs to that sheet. Only the newest host shows it.

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { c, pad, type } from '../theme';
import { useT } from '../i18n';
import { press } from '../haptics';

let current: string | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const set = (v: string | null) => {
  current = v;
  notify();
};
/** Mounted hosts, oldest first. */
let hosts: object[] = [];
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
  const [me] = useState(() => ({}));
  useEffect(() => {
    hosts = [...hosts, me];
    notify();
    return () => {
      hosts = hosts.filter((h) => h !== me);
      // A popup left open in a closing sheet must not jump to the screen behind it.
      current = null;
      notify();
    };
  }, [me]);
  const title = useSyncExternalStore(subscribe, () => (hosts[hosts.length - 1] === me ? current : null));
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
  card: { backgroundColor: c.sheet, borderRadius: 22, padding: 20, gap: 14 },
  text: { ...type.body, lineHeight: 23 },
  button: { alignSelf: 'flex-end', paddingHorizontal: 16, height: 38, justifyContent: 'center', borderRadius: 19, backgroundColor: c.raised },
  buttonText: { color: c.text, fontSize: 14, fontWeight: '600' },
});
