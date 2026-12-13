// Listening stats store (D70). Fed by the player (time listened, finishes) and by item pages the
// person opens (names for the top lists). Never makes a request; every entry point swallows its
// own errors so stats can never break playback or opening a page.

import type { CatalogItem } from '../adapters/types';
import { createStore } from './createStore';
import { favKeyOf, tagSlugOf } from './favourites';
import { plainSlug } from './favouritesMath';
import { type Named, type StatsState, addListen, emptyStats, noteFinished, noteMeta, repairStats } from './statsMath';
import { workKey } from './tasteMath';

export const stats = createStore('onsei:stats', emptyStats());

export async function loadStats(): Promise<void> {
  await stats.load();
  stats.set(repairStats(stats.get()));
}

const named = (links: { url: string; label: string }[] | undefined): Named[] =>
  (links ?? []).flatMap((l) => {
    const slug = tagSlugOf(l.url);
    return slug ? [{ key: plainSlug(slug), label: l.label }] : [];
  });

/** An item page was opened and parsed: remember what the work is, for the top lists. */
export function statsOpened(url: string, item: CatalogItem, at = Date.now()): void {
  try {
    const circleKey = item.circleUrl ? favKeyOf('circle', item.circleUrl) : undefined;
    stats.set((s) =>
      noteMeta(
        s,
        workKey(url),
        {
          url,
          title: item.title,
          ...(item.thumb ? { thumb: item.thumb } : {}),
          meta: {
            cvs: named(item.cvLinks),
            tags: named(item.tags),
            ...(circleKey && item.circle ? { circle: { key: circleKey, label: item.circle } } : {}),
          },
        },
        at,
      ),
    );
  } catch (e) {
    console.warn('stats', e);
  }
}

/** Already knows this work's names (from its page). */
export function statsKnows(url: string): boolean {
  return Boolean(stats.get().works[workKey(url)]?.meta);
}

/** Seconds the player actually played, written in one go (the player calls this every ~15 s). */
export function statsListened(url: string, sec: number, title: string, thumb?: string, at = Date.now()): void {
  try {
    stats.set((s: StatsState) => addListen(s, workKey(url), sec, at, { url, title, ...(thumb ? { thumb } : {}) }));
  } catch (e) {
    console.warn('stats', e);
  }
}

export function statsFinished(at = Date.now()): void {
  try {
    stats.set((s) => noteFinished(s, at));
  } catch (e) {
    console.warn('stats', e);
  }
}

/** Settings → "Reset stats". */
export const resetStats = () => stats.set(emptyStats());
