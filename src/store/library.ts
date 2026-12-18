import type { Item } from '../types';
import { createStore } from './createStore';
import { repairItems, repairPositions } from './libraryMath';
import {
  type Playlist,
  createPlaylist,
  deletePlaylist,
  migratePlaylists,
  pushRecent,
  renamePlaylist,
  setInPlaylist,
} from './playlists';

export const library = createStore('onsei:library', {
  /** Every work the app knows (saved, played or in a playlist): title, thumbnail, audio link… */
  items: [] as Item[],
  /** Resume positions in seconds, by item id. */
  positions: {} as Record<string, number>,
  /** "Listen later" first, then the person's own playlists (D61). */
  playlists: [] as Playlist[],
  /** Recently played item ids, newest first (last 50). */
  recent: [] as string[],
  /** The old single Library list has been moved into "Listen later". */
  playlistsMigrated: false,
});

/** Call once after library.load(): moves the old Library list into "Listen later" (first run only). */
export function ensurePlaylists(): void {
  const s = library.get();
  const items = repairItems(s.items);
  const playlists = migratePlaylists(items, s.playlists, s.playlistsMigrated);
  library.set({ items, positions: repairPositions(s.positions), playlists, playlistsMigrated: true, recent: Array.isArray(s.recent) ? s.recent : [] });
}

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function addPlaylist(name: string): void {
  library.set((s) => ({ playlists: createPlaylist(s.playlists, name, newId(), Date.now()) }));
}

export function renamePlaylistById(id: string, name: string): void {
  library.set((s) => ({ playlists: renamePlaylist(s.playlists, id, name) }));
}

export function removePlaylist(id: string): void {
  library.set((s) => ({ playlists: deletePlaylist(s.playlists, id) }));
}

export function setItemInPlaylist(playlistId: string, itemId: string, inside: boolean): void {
  library.set((s) => ({ playlists: setInPlaylist(s.playlists, playlistId, itemId, inside) }));
}

/** The player started this item: it goes to the top of Recently played. */
export function markPlayed(itemId: string): void {
  library.set((s) => ({ recent: pushRecent(s.recent, itemId) }));
}

export function removeFromRecent(itemId: string): void {
  library.set((s) => ({ recent: s.recent.filter((i) => i !== itemId) }));
}

/** Host name for display; never throws (a malformed saved URL must not crash a screen). */
export function hostLabel(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function getItem(id: string): Item | undefined {
  return library.get().items.find((i) => i.id === id);
}

export function addItem(url: string, knownTitle?: string): Item {
  const existing = library.get().items.find((i) => i.url === url);
  if (existing) return existing;
  let title = knownTitle ?? url;
  if (!knownTitle) {
    try {
      title = decodeURIComponent(new URL(url).pathname.split('/').pop() || url);
    } catch {
      // keep raw url
    }
  }
  const item: Item = { id: newId(), url, title, addedAt: Date.now() };
  library.set((s) => ({ items: [item, ...s.items] }));
  return item;
}

export function updateItem(id: string, patch: Partial<Item>): void {
  library.set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
}

export function removeItem(id: string): void {
  library.set((s) => {
    const positions = { ...s.positions };
    delete positions[id];
    return {
      items: s.items.filter((i) => i.id !== id),
      positions,
      playlists: s.playlists.map((p) => ({ ...p, itemIds: p.itemIds.filter((i) => i !== id) })),
      recent: s.recent.filter((i) => i !== id),
    };
  });
}

export function savePosition(id: string, sec: number): void {
  if (!Number.isFinite(sec)) return;
  library.set((s) => ({ positions: { ...s.positions, [id]: Math.floor(sec) } }));
}
