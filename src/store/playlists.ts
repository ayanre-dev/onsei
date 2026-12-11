// Playlists (D61). Pure functions over plain data; store/library.ts keeps the state.
// - "Listen later" (あとで聴く) always exists, first, can't be renamed or deleted.
// - "Recently played" (再生履歴) is not a playlist: an automatic list of the last 50 items played.
// - A work can be in any number of playlists. Newest added first.
// Nothing here makes a request.

import type { Item } from '../types';

export interface Playlist {
  id: string;
  /** Shown as is for the person's own playlists; the system one is named by the app's language. */
  name: string;
  system?: 'later';
  /** Newest added first. */
  itemIds: string[];
  createdAt: number;
}

export const LATER_ID = 'later';
export const RECENT_ID = 'recent';
export const RECENT_MAX = 50;
export const NAME_MAX = 60;

const later = (itemIds: string[] = [], createdAt = 0): Playlist => ({ id: LATER_ID, name: '', system: 'later', itemIds, createdAt });

/**
 * Before playlists existed, everything saved was in the one Library list: that list becomes
 * "Listen later" (same order, newest first). After that, only makes sure "Listen later" exists, first.
 */
export function migratePlaylists(items: Item[], playlists: Playlist[] | undefined, migrated: boolean): Playlist[] {
  // Damaged entries in storage are dropped or repaired, so the Library can't crash on them.
  const list = (Array.isArray(playlists) ? playlists : [])
    .filter((p): p is Playlist => p != null && typeof p === 'object' && typeof p.id === 'string' && p.id !== '')
    .map((p) => ({
      ...p,
      name: typeof p.name === 'string' ? p.name : '',
      itemIds: Array.isArray(p.itemIds) ? [...new Set(p.itemIds.filter((i): i is string => typeof i === 'string'))] : [],
      createdAt: typeof p.createdAt === 'number' ? p.createdAt : 0,
    }));
  if (!migrated) {
    const known = new Set(items.map((i) => i.id));
    const own = list.filter((p) => p.id !== LATER_ID);
    return [later(items.map((i) => i.id).filter((id) => known.has(id))), ...own];
  }
  const existing = list.find((p) => p.id === LATER_ID);
  return [existing ? { ...existing, system: 'later' } : later(), ...list.filter((p) => p.id !== LATER_ID)];
}

/** A cleaned-up name, or null if there's nothing usable. */
export function cleanName(raw: string | undefined): string | null {
  const name = (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  return name ? name : null;
}

export function createPlaylist(list: Playlist[], name: string, id: string, now: number): Playlist[] {
  const n = cleanName(name);
  if (!n) return list;
  return [...list, { id, name: n, itemIds: [], createdAt: now }];
}

export function renamePlaylist(list: Playlist[], id: string, name: string): Playlist[] {
  const n = cleanName(name);
  if (!n) return list;
  return list.map((p) => (p.id === id && !p.system ? { ...p, name: n } : p));
}

export function deletePlaylist(list: Playlist[], id: string): Playlist[] {
  return list.filter((p) => p.id !== id || p.system);
}

/** Put the item in (at the front) or take it out of one playlist. */
export function setInPlaylist(list: Playlist[], playlistId: string, itemId: string, inside: boolean): Playlist[] {
  return list.map((p) => {
    if (p.id !== playlistId) return p;
    const rest = p.itemIds.filter((i) => i !== itemId);
    return { ...p, itemIds: inside ? [itemId, ...rest] : rest };
  });
}

/** Ids of the playlists holding this item. */
export function playlistsOf(list: Playlist[], itemId: string): Set<string> {
  return new Set(list.filter((p) => p.itemIds.includes(itemId)).map((p) => p.id));
}

/** The item goes to the front of the history, which keeps the last RECENT_MAX. */
export function pushRecent(recent: string[], itemId: string): string[] {
  return [itemId, ...recent.filter((i) => i !== itemId)].slice(0, RECENT_MAX);
}

/** The cover of a list: the most recently added item that has a thumbnail. */
export function coverOf(itemIds: string[], items: Item[]): Item | undefined {
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const id of itemIds) {
    const it = byId.get(id);
    if (it?.thumb) return it;
  }
  return undefined;
}

/** The items of a list in its order, skipping ids whose item no longer exists. */
export function itemsOf(itemIds: string[], items: Item[]): Item[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return itemIds.map((id) => byId.get(id)).filter((i): i is Item => i != null);
}
