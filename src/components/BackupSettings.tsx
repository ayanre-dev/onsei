import { reloadAppAsync } from 'expo';
import { Directory, File } from 'expo-file-system';
import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n';
import { stopForRestore } from '../player/loadItem';
import { activeStream, player } from '../player/state';
import { decodeBackup, encodeBackup, MAX_BACKUP_BYTES, stageBackupRestore, type BackupData } from '../store/backup';
import { favourites } from '../store/favourites';
import { library } from '../store/library';
import { stats } from '../store/stats';
import { taste } from '../store/taste';
import { c, outline, radius } from '../theme';

export function BackupSettings() {
  const t = useT();
  const action = useRef(false);
  const [busy, setBusy] = useState(false);
  const finish = () => {
    action.current = false;
    setBusy(false);
  };

  const save = async () => {
    if (action.current) return;
    action.current = true;
    setBusy(true);
    try {
      const folder = await Directory.pickDirectoryAsync();
      const current = library.get();
      const playback = player.get();
      const stream = activeStream(playback);
      const positions = stream && playback.position > 0
        ? { ...current.positions, [stream.itemId]: Math.floor(playback.position) }
        : current.positions;
      const archive = encodeBackup({
        library: { ...current, positions },
        favourites: favourites.get(),
        stats: stats.get(),
        taste: taste.get(),
      });
      const bytes = new TextEncoder().encode(archive);
      if (bytes.byteLength > MAX_BACKUP_BYTES) throw new Error('Backup is too large');
      const name = 'Onsei-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
      const file = new File(folder, name);
      file.create();
      try {
        await file.write(bytes);
      } catch (error) {
        try {
          file.delete();
        } catch {
          // Keep the original write error.
        }
        throw error;
      }
      Alert.alert(t('backup.exported'), name);
    } catch (e) {
      if (!(e instanceof Error) || !('code' in e) || e.code !== 'ERR_FILE_PICKING_CANCELLED') {
        Alert.alert(t('backup.exportError'));
      }
    } finally {
      finish();
    }
  };

  const restore = async (data: BackupData) => {
    try {
      await stageBackupRestore(data);
    } catch {
      Alert.alert(t('backup.restoreError'));
      finish();
      return;
    }
    try {
      await stopForRestore();
      await reloadAppAsync('Restore Onsei backup');
    } catch {
      Alert.alert(t('backup.restart'));
    } finally {
      finish();
    }
  };

  const pick = async () => {
    if (action.current) return;
    action.current = true;
    setBusy(true);
    try {
      const picked = await File.pickFileAsync({ mimeTypes: ['application/json'] });
      if (picked.canceled) {
        finish();
        return;
      }
      if (picked.result.size > MAX_BACKUP_BYTES) throw new Error('Backup is too large');
      const data = decodeBackup(await picked.result.text());
      Alert.alert(t('backup.confirm'), t('backup.confirmBody', { works: data.library.items.length, lists: data.library.playlists.length }), [
        { text: t('cancel'), style: 'cancel', onPress: finish },
        { text: t('backup.restore'), style: 'destructive', onPress: () => void restore(data) },
      ], { onDismiss: finish });
    } catch {
      Alert.alert(t('backup.invalid'));
      finish();
    }
  };

  return (
    <View style={s.card} accessibilityState={{ busy }}>
      <View style={s.row}>
        <Text style={s.label}>{t('backup.title')}</Text>
        <Text style={s.hint}>{t('backup.hint')}</Text>
      </View>
      <Pressable style={[s.row, s.sep]} accessibilityRole="button" disabled={busy} onPress={() => void save()}>
        <Text style={s.label}>{t('backup.export')}</Text>
      </Pressable>
      <Pressable style={[s.row, s.sep]} accessibilityRole="button" disabled={busy} onPress={() => void pick()}>
        <Text style={s.label}>{t('backup.restore')}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  card: { ...outline, backgroundColor: c.surface, borderRadius: radius, overflow: 'hidden' },
  row: { padding: 14 },
  sep: { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth },
  label: { color: c.text, fontSize: 15 },
  hint: { color: c.muted, fontSize: 12, marginTop: 2 },
});
