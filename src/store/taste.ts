// Taste store (D64): fed by item pages the person opens and by the player's position saves.
// Never makes a request. Every entry point swallows its own errors: learning a taste must never
// break opening a page or playing a track.

import type { CatalogItem } from '../adapters/types';
import { createStore } from './createStore';
import { favKeyOf, tagSlugOf } from './favourites';
import { plainSlug } from './favouritesMath';
import { type TasteState, noteOpened, noteProgress, repairTaste, workKey } from './tasteMath';

export const taste = createStore('onsei:taste', { works: {}, seen: {} } as TasteState);

export async function loadTaste(): Promise<void> {
  await taste.load();
  taste.set(repairTaste(taste.get()));
}

const slugs = (links: { url: string }[] | undefined) =>
  (links ?? []).map((l) => tagSlugOf(l.url)).filter((s): s is string => Boolean(s)).map(plainSlug);

/** An item page was opened and parsed (`at`: when; a page learned from a saved copy uses its date). */
export function tasteOpened(url: string, item: CatalogItem, at = Date.now()): void {
  try {
    const circle = item.circleUrl ? favKeyOf('circle', item.circleUrl) : undefined;
    taste.set((s) =>
      noteOpened(
        s,
        url,
        {
          title: item.title,
          ...(item.thumb ? { thumb: item.thumb } : {}),
          tags: slugs(item.tags),
          cvs: slugs(item.cvLinks),
          ...(circle ? { circle } : {}),
          related: item.related ?? [],
        },
        at,
      ),
    );
  } catch (e) {
    console.warn('taste', e);
  }
}

/**
 * The player saved a position for a site work. Written only when something that counts changed.
 * Returns true when this save finished the work (past 75 %, once per listen-through).
 */
export function tasteProgress(url: string, pos: number, duration: number | undefined, title: string, thumb?: string, at = Date.now()): boolean {
  try {
    const s = taste.get();
    const next = noteProgress(s, url, pos, duration, at, { title, ...(thumb ? { thumb } : {}) });
    if (next === s) return false;
    taste.set(next);
    const key = workKey(url);
    return (next.works[key]?.finishes ?? 0) > (s.works[key]?.finishes ?? 0);
  } catch (e) {
    console.warn('taste', e);
    return false;
  }
}

/** Already learned from this work's page (its traits are known). */
export function tasteKnows(url: string): boolean {
  const w = taste.get().works[workKey(url)];
  return Boolean(w && w.openedAt > 0);
}

/** Settings → "Reset taste": forget the learned points. Favourites are kept. */
export const resetTaste = () => taste.set({ works: {}, seen: {} });
