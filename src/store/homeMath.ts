// Home's "Picked for you" (D76): a different mix every time, made only from what the phone already
// knows (works played, saved, opened, and the "More Like This" boxes of pages already opened).
// Pure and tested; the store is in home.ts. Nothing here makes a request.

import { type Favs, type TastePick, type TasteState, tastePicks, workKey, workPoints } from './tasteMath';

/**
 * Why a work is suggested: it fits the learned taste · a liked work's page points to it · it is
 * saved and not finished · it was finished a while ago · its page was opened but never played.
 */
export type PickKind = 'fit' | 'similar' | 'saved' | 'again' | 'opened';

export interface HomePick extends TastePick {
  key: string;
  kind: PickKind;
}

export interface Candidate extends HomePick {
  /** Bigger = more likely to be drawn. */
  weight: number;
}

export const MIX_SIZE = 10;
/** Works shown in recent mixes, remembered so the next mixes are different. */
export const SHOWN_MAX = 60;
/** A finished work can come back as "listen again" after this long. */
const AGAIN_AFTER_MS = 14 * 86_400_000;
/** Places reserved per kind first, so one big group can't fill the whole row. */
const SLOTS: readonly [PickKind, number][] = [
  ['fit', 4],
  ['similar', 3],
  ['saved', 2],
  ['again', 1],
];

/**
 * Everything that could be suggested, best reason first (a work appears once). Unlike the "Based
 * on your taste" list, one liked work pointing somewhere is enough, so a short history still
 * gives a full row. "Not for me" works are left out.
 */
export function homePool(
  state: TasteState,
  saved: readonly TastePick[],
  savedKeys: ReadonlySet<string>,
  favs: Favs,
  now: number,
  exclude: ReadonlySet<string> = new Set(),
): Candidate[] {
  const out = new Map<string, Candidate>();
  const add = (kind: PickKind, w: TastePick, weight: number) => {
    const key = workKey(w.url);
    if (!w.title || exclude.has(key) || out.has(key)) return;
    out.set(key, { key, kind, url: w.url, title: w.title, ...(w.thumb ? { thumb: w.thumb } : {}), weight });
  };

  const ranked = tastePicks(state, savedKeys, favs, now, 100);
  ranked.forEach((p, i) => {
    const opened = (state.works[workKey(p.url)]?.openedAt ?? 0) > 0;
    add(opened ? 'fit' : 'similar', p, 3 - (2 * i) / ranked.length);
  });

  const works = Object.entries(state.works).map(([key, w]) => ({ key, w, pts: workPoints(w, savedKeys.has(key), now) }));
  for (const s of saved) {
    const key = workKey(s.url);
    const w = state.works[key];
    if (w && (w.finishes > 0 || workPoints(w, savedKeys.has(key), now) < 0)) continue;
    add('saved', s, 1);
  }
  const top = works.reduce((m, x) => Math.max(m, x.pts), 0) || 1;
  for (const { w, pts } of works) {
    if (pts <= 0) continue;
    for (const r of w.related) {
      const known = state.works[r];
      if (state.seen[r] && !(known && (known.openedAt > 0 || known.played))) add('similar', state.seen[r], 0.3 + pts / top);
    }
  }
  for (const { w, pts } of works) {
    if (pts < 0) continue;
    if (w.finishes > 0) {
      if (now - w.lastAt > AGAIN_AFTER_MS) add('again', w, Math.min(3, w.finishes));
    } else add('opened', w, 0.3);
  }
  return [...out.values()];
}

/** Weighted draw without repeats: the first `n` of the result are the draw. */
function draw(list: readonly Candidate[], random: () => number): Candidate[] {
  return list
    .map((c) => ({ c, r: Math.pow(random(), 1 / c.weight) }))
    .sort((a, b) => b.r - a.r)
    .map((x) => x.c);
}

const strip = ({ weight: _w, ...p }: Candidate): HomePick => p;

/**
 * A new mix. Works from recent mixes (`shown`, oldest first) are used only when nothing else is
 * left, the longest-ago ones first. `keep` stays at the front (topping up a short row).
 */
export function pickMix(
  pool: readonly Candidate[],
  shown: readonly string[],
  random: () => number,
  size = MIX_SIZE,
  keep: readonly HomePick[] = [],
): HomePick[] {
  const used = new Set(keep.map((p) => p.key));
  const room = Math.max(0, size - keep.length);
  const before = new Set(shown);
  const fresh = draw(pool.filter((c) => !used.has(c.key) && !before.has(c.key)), random);
  const chosen: Candidate[] = [];
  const take = (c: Candidate) => {
    if (chosen.length >= room || used.has(c.key)) return;
    used.add(c.key);
    chosen.push(c);
  };
  for (const [kind, n] of SLOTS) fresh.filter((c) => c.kind === kind).slice(0, n).forEach(take);
  fresh.forEach(take);
  if (chosen.length < room) {
    const byKey = new Map(pool.map((c) => [c.key, c]));
    for (const key of shown) {
      const c = byKey.get(key);
      if (c) take(c);
    }
  }
  // Drawn group by group above: mix the order.
  return [...keep, ...draw(chosen, random).map(strip)];
}

/** Remember what was shown, newest last. */
export function rememberShown(shown: readonly string[], picks: readonly HomePick[]): string[] {
  const now = new Set(picks.map((p) => p.key));
  return [...shown.filter((k) => !now.has(k)), ...now].slice(-SHOWN_MAX);
}
