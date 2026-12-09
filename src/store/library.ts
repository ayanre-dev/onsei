import type { Item } from '../types';
import { createStore } from './createStore';

export const library = createStore('onsei:library', {
  items: [] as Item[],
  /** Resume positions in seconds, by item id. */
  positions: {} as Record<string, number>,
});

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
  const item: Item = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, url, title, addedAt: Date.now() };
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
    return { items: s.items.filter((i) => i.id !== id), positions };
  });
}

export function savePosition(id: string, sec: number): void {
  if (!Number.isFinite(sec)) return;
  library.set((s) => ({ positions: { ...s.positions, [id]: Math.floor(sec) } }));
}
