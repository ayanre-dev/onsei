// Favourites (D63): voice actors, circles and tags the person starred. Pure and tested; the store
// is in favourites.ts. Stored on the phone only; no requests.

export type FavKind = 'cv' | 'circle' | 'tag';

export interface Favourite {
  kind: FavKind;
  /** Tag / CV: the tag slug (decoded, lower case). Circle: its listing address. */
  key: string;
  label: string;
  /** The site listing it opens. */
  url: string;
  addedAt: number;
}

/** More than anyone will star; oldest dropped first. */
export const FAV_MAX = 300;
const LABEL_MAX = 120;
const KINDS: readonly FavKind[] = ['cv', 'circle', 'tag'];

export const sameFav = (a: Pick<Favourite, 'kind' | 'key'>, b: Pick<Favourite, 'kind' | 'key'>) => a.kind === b.kind && a.key === b.key;

export const isFav = (list: readonly Favourite[], kind: FavKind, key: string) => list.some((f) => f.kind === kind && f.key === key);

/** Add (newest first) or remove. */
export function toggleFav(list: readonly Favourite[], fav: Omit<Favourite, 'addedAt'>, now: number): Favourite[] {
  if (isFav(list, fav.kind, fav.key)) return list.filter((f) => !sameFav(f, fav));
  const label = fav.label.trim().slice(0, LABEL_MAX) || fav.key;
  return [{ ...fav, label, addedAt: now }, ...list].slice(0, FAV_MAX);
}

/** Whatever storage held, a clean list: known kinds, text fields, no duplicates, capped. */
export function repairFavourites(raw: unknown): Favourite[] {
  if (!Array.isArray(raw)) return [];
  const out: Favourite[] = [];
  for (const f of raw as Partial<Favourite>[]) {
    if (!f || typeof f !== 'object') continue;
    if (!KINDS.includes(f.kind as FavKind) || typeof f.key !== 'string' || !f.key || typeof f.url !== 'string' || !f.url) continue;
    const fav: Favourite = {
      kind: f.kind as FavKind,
      key: f.key,
      label: typeof f.label === 'string' && f.label.trim() ? f.label.trim().slice(0, LABEL_MAX) : f.key,
      url: f.url,
      addedAt: typeof f.addedAt === 'number' && Number.isFinite(f.addedAt) ? f.addedAt : 0,
    };
    if (!out.some((o) => sameFav(o, fav))) out.push(fav);
  }
  return out.slice(0, FAV_MAX);
}

/** Browse's chips: voice actors, then tags, then circles; newest first within each. */
export function chipOrder(list: readonly Favourite[]): Favourite[] {
  const rank = { cv: 0, tag: 1, circle: 2 } as const;
  return [...list].sort((a, b) => rank[a.kind] - rank[b.kind] || b.addedAt - a.addedAt);
}

/** A tag slug as the favourites and taste stores keep it: decoded and lower case. */
export function plainSlug(slug: string): string {
  try {
    return decodeURIComponent(slug).toLowerCase();
  } catch {
    return slug.toLowerCase();
  }
}
