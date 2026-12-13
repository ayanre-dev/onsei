// Listening stats store (D70). Fed by the player (time listened, finishes) and by item pages the
// person opens (names for the top lists). Never makes a request; every entry point swallows its
// own errors so stats can never break playback or opening a page.

import type { CatalogItem } from '../adapters/types';
import { createStore } from './createStore';
import { favKeyOf, tagSlugOf } from './favourites';
import { plainSlug } from './favouritesMath';
import { type Named, type OldWork, type StatsState, addListen, backfillOld, emptyStats, noteFinished, noteMeta, repairStats } from './statsMath';
import { type TasteState, workKey } from './tasteMath';
import type { Item } from '../types';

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

/** The circle's name from its key (`host/category/name/`) when its page label isn't known. */
const circleLabel = (key: string) => {
  const last = key.replace(/\/+$/, '').split('/').pop() ?? key;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

/**
 * Once (D74): works played before stats existed, with time estimated from how far each got (the
 * furthest point taste saw, or the saved resume position). Zero requests; never on a date.
 */
export function statsBackfill(items: readonly Item[], positions: Record<string, number>, tasteState: TasteState, at = Date.now()): void {
  try {
    if (stats.get().backfilled) return;
    const byKey = new Map<string, OldWork>();
    for (const it of items) {
      const pos = positions[it.id] ?? 0;
      if (!(pos > 0)) continue;
      const key = workKey(it.url);
      byKey.set(key, { key, url: it.url, title: it.title, ...(it.thumb ? { thumb: it.thumb } : {}), reached: it.duration ? Math.min(pos, it.duration) : pos, finishes: 0 });
    }
    for (const [key, w] of Object.entries(tasteState.works)) {
      if (!w.played && !(w.maxPos > 0)) continue;
      const prev = byKey.get(key);
      const reachedRaw = Math.max(prev?.reached ?? 0, w.maxPos);
      const reached = w.duration ? Math.min(reachedRaw, w.duration) : reachedRaw;
      const meta =
        w.openedAt > 0
          ? {
              cvs: w.cvs.map((k) => ({ key: k, label: k })),
              tags: w.tags.map((k) => ({ key: k, label: k })),
              ...(w.circle ? { circle: { key: w.circle, label: circleLabel(w.circle) } } : {}),
            }
          : undefined;
      byKey.set(key, {
        key,
        url: prev?.url ?? w.url,
        title: prev?.title || w.title,
        ...(prev?.thumb || w.thumb ? { thumb: prev?.thumb || w.thumb } : {}),
        reached,
        finishes: w.finishes,
        ...(meta ? { meta } : {}),
      });
    }
    stats.set((s) => backfillOld(s, [...byKey.values()], at));
  } catch (e) {
    console.warn('stats backfill', e);
  }
}

/** Settings → "Reset stats". */
// Reset doesn't bring the old estimate back (it stays marked as made).
export const resetStats = () => stats.set({ ...emptyStats(), backfilled: true });
