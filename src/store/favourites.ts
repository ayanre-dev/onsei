// Favourites store (D63). Starred on the item screen, managed in Settings → Favourites, shown as
// chips in Browse. No requests.

import { catalogAdapter } from '../site';
import { createStore } from './createStore';
import { type FavKind, type Favourite, isFav, plainSlug, repairFavourites, toggleFav } from './favouritesMath';

export type { FavKind, Favourite };

export const favourites = createStore('onsei:favourites', { list: [] as Favourite[] });

/** Load, then repair whatever storage held (a damaged list must never crash a screen). */
export async function loadFavourites(): Promise<void> {
  await favourites.load();
  favourites.set({ list: repairFavourites(favourites.get().list) });
}

/** The single tag a listing address is (`/tag/<slug>/`), encoded as the site writes it. */
export const tagSlugOf = (url: string): string | undefined => catalogAdapter?.catalog.tagSlug?.(url);

/**
 * The favourite key for a link: tags and voice actors by their tag slug, circles by address.
 * Undefined when the link can't be a favourite (a voice actor without a tag page, a bad address).
 */
export function favKeyOf(kind: FavKind, url: string): string | undefined {
  if (kind === 'circle') {
    try {
      const u = new URL(url);
      return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '')}/`;
    } catch {
      return undefined;
    }
  }
  const slug = tagSlugOf(url);
  return slug ? plainSlug(slug) : undefined;
}

export function toggleFavourite(kind: FavKind, label: string, url: string): void {
  const key = favKeyOf(kind, url);
  if (!key) return;
  favourites.set((s) => ({ list: toggleFav(s.list, { kind, key, label, url }, Date.now()) }));
}

export function removeFavourite(f: Pick<Favourite, 'kind' | 'key'>): void {
  favourites.set((s) => ({ list: s.list.filter((x) => !(x.kind === f.kind && x.key === f.key)) }));
}

export const isFavourite = (list: readonly Favourite[], kind: FavKind, url: string) => {
  const key = favKeyOf(kind, url);
  return key ? isFav(list, kind, key) : false;
};
