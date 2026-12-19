import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Item } from '../types';
import { type Favourite, repairFavourites } from './favouritesMath';
import type { library } from './library';
import { repairItems, repairPositions } from './libraryMath';
import { migratePlaylists, type Playlist, RECENT_MAX } from './playlists';
import { repairStats, type StatsState } from './statsMath';
import { repairTaste, type TasteState } from './tasteMath';

const PENDING_KEY = 'onsei:backup:pending';
export const MAX_BACKUP_BYTES = 8 * 1024 * 1024;

export interface BackupData {
  library: ReturnType<typeof library.get>;
  favourites: { list: Favourite[] };
  stats: StatsState;
  taste: TasteState;
}

function record(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

function webUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function portableItem(item: Item): Item {
  const { id, url, title, addedAt, artist, thumb, chapters, duration, gone, mediaUrl, expiresAt, totalLength } = item;
  const stableMedia = mediaUrl && expiresAt == null && webUrl(mediaUrl) && !new URL(mediaUrl).search;

  return {
    id, url, title, addedAt,
    ...(artist ? { artist } : {}),
    ...(chapters ? { chapters } : {}),
    ...(duration != null ? { duration } : {}),
    ...(typeof gone === 'boolean' ? { gone } : {}),
    ...(thumb && webUrl(thumb) ? { thumb } : {}),
    ...(stableMedia ? { mediaUrl, ...(totalLength != null ? { totalLength } : {}) } : {}),
  };
}

function cleanLibrary(raw: Record<string, unknown>): BackupData['library'] {
  if (!Array.isArray(raw.items) || !Array.isArray(raw.playlists) || !Array.isArray(raw.recent) || !record(raw.positions)) {
    throw new Error('Invalid library in backup');
  }
  const items = repairItems(raw.items).map(portableItem);
  if (items.length !== raw.items.length || items.some((item) => !webUrl(item.url))) {
    throw new Error('Invalid works in backup');
  }
  const known = new Set(items.map((item) => item.id));
  const playlists = migratePlaylists(items, raw.playlists as Playlist[], raw.playlistsMigrated === true)
    .map((p) => ({
      id: p.id, name: p.name, createdAt: p.createdAt,
      ...(p.system === 'later' ? { system: p.system } : {}),
      itemIds: p.itemIds.filter((id) => known.has(id)),
    }));
  return {
    items,
    positions: Object.fromEntries(Object.entries(repairPositions(raw.positions)).filter(([id]) => known.has(id))),
    playlists,
    playlistsMigrated: true,
    recent: [...new Set(raw.recent.filter((id): id is string => typeof id === 'string' && known.has(id)))].slice(0, RECENT_MAX),
  };
}

export function encodeBackup(data: BackupData): string {
  return JSON.stringify({
    format: 'onsei',
    version: 1,
    data: {
      library: { ...data.library, items: data.library.items.map(portableItem) },
      favourites: data.favourites,
      stats: data.stats,
      taste: data.taste,
    },
  });
}

/** Reject unknown versions and incomplete archives before asking the user to replace anything. */
export function decodeBackup(text: string): BackupData {
  if (text.length > MAX_BACKUP_BYTES) throw new Error('Backup is too large');
  const archive: unknown = JSON.parse(text);
  if (!record(archive) || archive.format !== 'onsei' || archive.version !== 1 || !record(archive.data)) {
    throw new Error('Unsupported Onsei backup');
  }
  const { library, favourites, stats, taste } = archive.data;
  if (
    !record(library) || !record(favourites) || !Array.isArray(favourites.list) ||
    !record(stats) || !record(stats.days) || !record(stats.works) || !record(stats.traits) ||
    !record(stats.finished) || !record(stats.earlier) || typeof stats.backfilled !== 'boolean' ||
    !record(taste) || !record(taste.works) || !record(taste.seen)
  ) {
    throw new Error('Incomplete Onsei backup');
  }
  return {
    library: cleanLibrary(library),
    favourites: { list: repairFavourites(favourites.list) },
    stats: repairStats(stats),
    taste: repairTaste(taste),
  };
}

export async function stageBackupRestore(data: BackupData): Promise<void> {
  await AsyncStorage.setItem(PENDING_KEY, encodeBackup(data));
}

let restoring: Promise<boolean> | undefined;

/** Apply before the stores load. Keep the staged copy until all writes succeed so a retry is safe. */
export function applyPendingBackup(): Promise<boolean> {
  restoring ??= (async () => {
    const text = await AsyncStorage.getItem(PENDING_KEY).catch(() => AsyncStorage.getItem(PENDING_KEY));
    if (text == null) return false;
    const data = decodeBackup(text);
    await AsyncStorage.multiSet([
      ['onsei:library', JSON.stringify(data.library)],
      ['onsei:favourites', JSON.stringify(data.favourites)],
      ['onsei:stats', JSON.stringify(data.stats)],
      ['onsei:taste', JSON.stringify(data.taste)],
    ]);
    await AsyncStorage.removeItem(PENDING_KEY);
    return true;
  })().finally(() => { restoring = undefined; });
  return restoring;
}
