// Home's "Picked for you" store (D76). A new mix is made when the app opens, when it comes back
// after a while, on pull-to-refresh and on a tap on the Home tab. Read from the phone only: no
// request, ever. Swallows its own errors, so a bad record can't break the first screen.

import type { Item } from '../types';
import { isCatalogPage } from './catalog';
import { createStore } from './createStore';
import { favourites } from './favourites';
import { type HomePick, MIX_SIZE, homePool, pickMix, rememberShown } from './homeMath';
import { library } from './library';
import { FINISH_FRACTION, workKey } from './tasteMath';
import { taste } from './taste';

/** Away at least this long → a new mix when the app comes back. */
export const NEW_MIX_AFTER_MS = 30 * 60_000;

export const home = createStore('onsei:home', {
  picks: [] as HomePick[],
  /** Work keys shown in recent mixes, oldest first. */
  shown: [] as string[],
});

export async function loadHome(): Promise<void> {
  await home.load();
  const { shown } = home.get();
  // The old row is never shown again: opening the app makes a new one.
  home.set({ picks: [], shown: Array.isArray(shown) ? shown.filter((k) => typeof k === 'string') : [] });
}

/** The last played work that isn't finished yet, for "Continue listening". */
export function continueItem(items: readonly Item[], recent: readonly string[], positions: Record<string, number>): Item | undefined {
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const id of recent) {
    const it = byId.get(id);
    const pos = positions[id] ?? 0;
    if (it && !it.gone && pos > 30 && !(it.duration && pos >= it.duration * FINISH_FRACTION)) return it;
  }
  return undefined;
}

function pool() {
  const { items, playlists, recent, positions } = library.get();
  const inPlaylist = new Set(playlists.flatMap((p) => p.itemIds));
  const site = items.filter((i) => isCatalogPage(i.url));
  const saved = site.filter((i) => inPlaylist.has(i.id) && !(i.duration && (positions[i.id] ?? 0) >= i.duration * FINISH_FRACTION));
  const exclude = new Set(site.filter((i) => i.gone).map((i) => workKey(i.url)));
  const next = continueItem(items, recent, positions);
  if (next) exclude.add(workKey(next.url)); // already at the top of Home
  const favList = favourites.get().list;
  const of = (kind: string) => new Set(favList.filter((f) => f.kind === kind).map((f) => f.key));
  return homePool(
    taste.get(),
    saved,
    new Set(site.filter((i) => inPlaylist.has(i.id)).map((i) => workKey(i.url))),
    { tags: of('tag'), cvs: of('cv'), circles: of('circle') },
    Date.now(),
    exclude,
  );
}

function make(keep: HomePick[]): void {
  try {
    const { picks, shown } = home.get();
    const next = pickMix(pool(), shown, Math.random, MIX_SIZE, keep);
    if (keep.length && next.length === picks.length) return;
    if (!next.length && !picks.length) return;
    home.set({ picks: next, shown: rememberShown(shown, next) });
  } catch (e) {
    console.warn('home picks', e);
  }
}

export const newMix = () => make([]);

/** Fill a row that came up short (old works are still being learned just after startup). */
export function topUpMix(): void {
  const { picks } = home.get();
  if (picks.length < MIX_SIZE) make(picks);
}
