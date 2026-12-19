import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyPendingBackup, type BackupData, decodeBackup, encodeBackup, stageBackupRestore } from '../backup';
import { emptyStats } from '../statsMath';

jest.mock('@react-native-async-storage/async-storage', () => {
  const data = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => data.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => { data.set(key, value); }),
      multiSet: jest.fn(async (entries: [string, string][]) => {
        for (const [key, value] of entries) data.set(key, value);
      }),
      removeItem: jest.fn(async (key: string) => { data.delete(key); }),
      clear: async () => { data.clear(); },
    },
  };
});

const url = 'https://example.test/work/';
const base: BackupData = {
  library: {
    items: [{ id: 'a', url, title: '\u97f3', addedAt: 1, duration: 480 }],
    positions: { a: 231 },
    playlists: [
      { id: 'later', name: '', system: 'later', itemIds: ['a'], createdAt: 0 },
      { id: 'saved', name: 'Saved', itemIds: ['a'], createdAt: 2 },
    ],
    recent: ['a'],
    playlistsMigrated: true,
  },
  favourites: {
    list: [{ kind: 'tag', key: 'example', label: 'Example', url: 'https://example.test/tag/example/', addedAt: 2 }],
  },
  stats: { ...emptyStats(), days: { '2026-12-19': 150 }, backfilled: true },
  taste: { works: {}, seen: { 'example.test/work/': { url, title: 'Example' } } },
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

it('round-trips library, listening data and favourites without changing their IDs', () => {
  const decoded = decodeBackup(encodeBackup(base));
  expect(decoded).toEqual(base);
});

it('omits a resolved signed stream URL while keeping the work and resume position', () => {
  const data = {
    ...base,
    library: {
      ...base.library,
      items: [{ ...base.library.items[0], mediaUrl: 'https://media.example.test/a.m3u8?token=secret', expiresAt: 42 }],
    },
  };
  const encoded = encodeBackup(data);
  expect(encoded).not.toContain('token=secret');
  expect(decodeBackup(encoded).library.items[0]).toMatchObject({ url, duration: 480 });
  expect(decodeBackup(encoded).library.positions).toEqual({ a: 231 });
});

it.each([
  'broken JSON',
  '{"format":"onsei","version":2,"data":{}}',
  '{"format":"onsei","version":1,"data":{"library":{}}}',
])('rejects an invalid or incomplete archive and leaves storage alone', (archive) => {
  expect(() => decodeBackup(archive)).toThrow();
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  expect(AsyncStorage.multiSet).not.toHaveBeenCalled();
});

it('stages a restore, then applies it once without changing request limits or saved pages', async () => {
  await AsyncStorage.setItem('onsei:net:budget', 'budget');
  await AsyncStorage.setItem('onsei:site:net:cache', 'cache');
  await AsyncStorage.setItem('onsei:settings', 'settings');
  await stageBackupRestore(base);
  expect(await AsyncStorage.getItem('onsei:library')).toBeNull();
  await expect(applyPendingBackup()).resolves.toBe(true);
  expect(JSON.parse((await AsyncStorage.getItem('onsei:library'))!)).toEqual(base.library);
  expect(JSON.parse((await AsyncStorage.getItem('onsei:favourites'))!)).toEqual(base.favourites);
  expect(JSON.parse((await AsyncStorage.getItem('onsei:stats'))!)).toEqual(base.stats);
  expect(await AsyncStorage.getItem('onsei:net:budget')).toBe('budget');
  expect(await AsyncStorage.getItem('onsei:site:net:cache')).toBe('cache');
  expect(await AsyncStorage.getItem('onsei:settings')).toBe('settings');
  await expect(applyPendingBackup()).resolves.toBe(false);
  expect(AsyncStorage.multiSet).toHaveBeenCalledTimes(1);
});

it('keeps a staged backup after a failed write so it can be retried', async () => {
  await stageBackupRestore(base);
  jest.mocked(AsyncStorage.multiSet).mockRejectedValueOnce(new Error('disk error'));
  await expect(applyPendingBackup()).rejects.toThrow('disk error');
  expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
  await expect(applyPendingBackup()).resolves.toBe(true);
  expect(AsyncStorage.removeItem).toHaveBeenCalledTimes(1);
});
