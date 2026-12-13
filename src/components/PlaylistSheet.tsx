// "Save to" sheet (D61), like YouTube's: every playlist with a square box, filled when the work
// is in it. Each tap saves at once; any number of playlists. Playlists are created only in the
// Library tab, so there is no "new playlist" here. No request is made.

import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store/createStore';
import { library, setItemInPlaylist } from '../store/library';
import type { Playlist } from '../store/playlists';
import { c, pad, radius } from '../theme';
import { useT } from '../i18n';
import { tap } from '../haptics';

export function playlistName(p: Playlist, t: ReturnType<typeof useT>): string {
  return p.system === 'later' ? t('pl.later') : p.name;
}

export function PlaylistSheet({ itemId, onClose }: { itemId: string | null; onClose: () => void }) {
  const playlists = useStore(library, (s) => s.playlists);
  const insets = useSafeAreaInsets();
  const t = useT();
  return (
    <Modal visible={itemId != null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel={t('done')} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={s.header}>
          <Text style={s.heading}>{t('pl.saveTo')}</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={s.done}>{t('done')}</Text>
          </Pressable>
        </View>
        <ScrollView style={{ maxHeight: 360 }}>
          {itemId != null &&
            playlists.map((p) => {
              const inside = p.itemIds.includes(itemId);
              return (
                <Pressable
                  key={p.id}
                  style={({ pressed }) => [s.row, pressed && { backgroundColor: c.raised }]}
                  onPress={() => {
                    tap();
                    setItemInPlaylist(p.id, itemId, !inside);
                  }}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: inside }}
                >
                  <View style={[s.box, inside && s.boxOn]} />
                  <Text style={s.name} numberOfLines={1}>
                    {playlistName(p, t)}
                  </Text>
                </Pressable>
              );
            })}
        </ScrollView>
        <Text style={s.hint}>{t('pl.sheetHint')}</Text>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: radius * 1.6,
    borderTopRightRadius: radius * 1.6,
    borderColor: c.border,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: pad, paddingVertical: 12 },
  heading: { color: c.text, fontSize: 17, fontWeight: '600' },
  done: { color: c.accent, fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: pad, paddingVertical: 14 },
  // Empty square; filled with the text colour when the work is in the playlist. No tick mark.
  box: { width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: c.muted },
  boxOn: { backgroundColor: c.text, borderColor: c.text },
  name: { color: c.text, fontSize: 16, flex: 1 },
  hint: { color: c.faint, fontSize: 12, paddingHorizontal: pad, paddingTop: 10 },
});
