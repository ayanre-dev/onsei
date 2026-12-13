import {
  FAV_WEIGHT,
  HALF_LIFE_MS,
  SEEN_MAX,
  TASTE_LIMIT,
  WORKS_MAX,
  type TasteState,
  buildProfile,
  finishedKeys,
  noteOpened,
  noteProgress,
  repairTaste,
  tastePicks,
  workKey,
  workPoints,
} from '../tasteMath';

const DAY = 86_400_000;
const T0 = 1_800_000_000_000;
const SITE = 'https://japaneseasmr.com/';
const empty: TasteState = { works: {}, seen: {} };
const noFavs = { tags: new Set<string>(), cvs: new Set<string>(), circles: new Set<string>() };
const none = new Set<string>();

const open = (s: TasteState, id: number, tags: string[], extra: Partial<Parameters<typeof noteOpened>[2]> = {}, at = T0) =>
  noteOpened(s, `${SITE}${id}/`, { title: `Work ${id}`, thumb: `https://pic/${id}.jpg`, tags, cvs: [], related: [], ...extra }, at);
/** Listen from 0 to the end of a 1-hour track. */
const finish = (s: TasteState, id: number, at = T0) => {
  let st = s;
  for (const pos of [0, 600, 1800, 3300]) st = noteProgress(st, `${SITE}${id}/`, pos, 3600, at, { title: '' });
  return st;
};

describe('workKey', () => {
  it('one key whatever the form of the address', () => {
    const k = workKey(`${SITE}153114/`);
    expect(workKey('https://www.japaneseasmr.com/153114')).toBe(k);
    expect(workKey('https://JapaneseASMR.com/153114/?x=1#c')).toBe(k);
    expect(workKey('not a url')).toBe('not a url');
  });
});

describe('progress', () => {
  it('counts a finish once, and a replay only after going back below half', () => {
    let s = finish(empty, 1);
    expect(s.works[workKey(`${SITE}1/`)].finishes).toBe(1);
    // More saves near the end: still one finish.
    s = noteProgress(s, `${SITE}1/`, 3500, 3600, T0, { title: '' });
    s = noteProgress(s, `${SITE}1/`, 3590, 3600, T0, { title: '' });
    expect(s.works[workKey(`${SITE}1/`)].finishes).toBe(1);
    s = finish(s, 1);
    expect(s.works[workKey(`${SITE}1/`)].finishes).toBe(2);
    expect(finishedKeys(s).has(workKey(`${SITE}1/`))).toBe(true);
  });

  it('past 75 % counts as finished; 74 % does not', () => {
    const k = workKey(`${SITE}1/`);
    const below = noteProgress(empty, `${SITE}1/`, 2664, 3600, T0, { title: '' });
    expect(below.works[k].finishes).toBe(0);
    const past = noteProgress(below, `${SITE}1/`, 2700, 3600, T0, { title: '' });
    expect(past.works[k].finishes).toBe(1);
    expect(finishedKeys(past).has(k)).toBe(true);
  });

  it('returns the same state when nothing that counts changed (no storage write)', () => {
    const s = noteProgress(empty, `${SITE}1/`, 100, 3600, T0, { title: 'a' });
    expect(noteProgress(s, `${SITE}1/`, 120, 3600, T0 + 15_000, { title: 'a' })).toBe(s);
    expect(noteProgress(s, `${SITE}1/`, 200, 3600, T0 + 30_000, { title: 'a' })).not.toBe(s);
  });

  it('ignores nonsense positions', () => {
    expect(noteProgress(empty, `${SITE}1/`, NaN, 3600, T0, { title: '' })).toBe(empty);
    expect(noteProgress(empty, `${SITE}1/`, -5, 3600, T0, { title: '' })).toBe(empty);
  });

  it('without a known length it never counts a finish', () => {
    const s = noteProgress(empty, `${SITE}1/`, 99999, undefined, T0, { title: '' });
    expect(s.works[workKey(`${SITE}1/`)].finishes).toBe(0);
  });
});

describe('points', () => {
  const base = open(empty, 1, ['a']).works[workKey(`${SITE}1/`)];
  it('follows the table', () => {
    expect(workPoints(base, false, T0)).toBe(1);
    expect(workPoints(base, true, T0)).toBe(4);
    const done = finish(open(empty, 1, ['a']), 1).works[workKey(`${SITE}1/`)];
    expect(workPoints(done, false, T0)).toBe(1 + 2 + 3 + 5);
    const twice = finish(finish(open(empty, 1, ['a']), 1), 1).works[workKey(`${SITE}1/`)];
    expect(workPoints(twice, true, T0)).toBe(1 + 2 + 3 + 5 + 3 + 4);
  });

  it('fade by half every 60 days', () => {
    expect(workPoints(base, false, T0 + HALF_LIFE_MS)).toBeCloseTo(0.5);
  });

  it('a quick skip left for days is negative, unless the work was saved', () => {
    const s = noteProgress(open(empty, 1, ['a']), `${SITE}1/`, 40, 3600, T0, { title: '' });
    const w = s.works[workKey(`${SITE}1/`)];
    expect(workPoints(w, false, T0 + DAY)).toBeGreaterThan(0); // not yet: maybe they come back
    expect(workPoints(w, false, T0 + 4 * DAY)).toBeLessThan(0);
    expect(workPoints(w, true, T0 + 4 * DAY)).toBeGreaterThan(0);
  });
});

describe('profile', () => {
  it('a tag on every work counts for nothing; a rarer liked tag counts', () => {
    let s = empty;
    for (let i = 1; i <= 10; i++) s = open(s, i, i <= 3 ? ['binaural', 'ear-cleaning'] : ['binaural', `other${i}`]);
    for (const i of [1, 2, 3]) s = finish(s, i);
    const p = buildProfile(s, none, noFavs, T0);
    expect(p.tags.get('binaural') ?? 0).toBeCloseTo(0);
    expect(p.tags.get('ear-cleaning')).toBeCloseTo(1);
  });

  it('a trait needs two works before it counts', () => {
    const s = finish(open(empty, 1, ['solo']), 1);
    expect(buildProfile(s, none, noFavs, T0).tags.has('solo')).toBe(false);
  });

  it('a voice actor on most works is not damped (that is the taste)', () => {
    let s = empty;
    for (let i = 1; i <= 4; i++) s = finish(open(s, i, [], { cvs: ['cv-a'] }), i);
    expect(buildProfile(s, none, noFavs, T0).cvs.get('cv-a')).toBeCloseTo(1);
  });

  it('favourites outweigh anything learned', () => {
    const p = buildProfile(empty, none, { ...noFavs, tags: new Set(['fav']) }, T0);
    expect(p.tags.get('fav')).toBe(FAV_WEIGHT);
  });
});

describe('tastePicks', () => {
  it('ranks unfinished opened works by fit, never finished ones', () => {
    let s = empty;
    for (const i of [1, 2, 3]) s = finish(open(s, i, ['ear-cleaning']), i);
    for (const i of [4, 5, 6]) s = open(s, i, ['other']);
    s = open(s, 7, ['ear-cleaning']); // fits, not finished
    s = open(s, 8, ['nothing-in-common']);
    const picks = tastePicks(s, none, noFavs, T0);
    expect(picks.map((p) => p.url)).toEqual([`${SITE}7/`]);
    expect(picks[0]).toEqual({ url: `${SITE}7/`, title: 'Work 7', thumb: 'https://pic/7.jpg' });
  });

  it('suggests a never-opened work that two liked works point to, not one that only one does', () => {
    const rel = (id: number) => ({ url: `${SITE}${id}/`, title: `R${id}`, thumb: `https://pic/r${id}.jpg` });
    let s = empty;
    s = finish(open(s, 1, ['a'], { related: [rel(100), rel(200)] }), 1);
    s = finish(open(s, 2, ['b'], { related: [rel(100)] }), 2);
    const picks = tastePicks(s, none, noFavs, T0);
    expect(picks.map((p) => p.url)).toEqual([`${SITE}100/`]);
    expect(picks[0].title).toBe('R100');
  });

  it('a related work that was opened since is judged as an opened work instead', () => {
    const rel = { url: `${SITE}100/`, title: 'R', thumb: undefined };
    let s = finish(open(empty, 1, ['a'], { related: [rel] }), 1);
    s = finish(open(s, 2, ['a'], { related: [rel] }), 2);
    s = finish(open(s, 100, ['z']), 100);
    expect(tastePicks(s, none, noFavs, T0).map((p) => p.url)).not.toContain(`${SITE}100/`);
  });

  it('is capped and empty when nothing is known', () => {
    expect(tastePicks(empty, none, noFavs, T0)).toEqual([]);
    let s = empty;
    for (let i = 0; i < 80; i++) s = open(s, i, ['fav']);
    expect(tastePicks(s, none, { ...noFavs, tags: new Set(['fav']) }, T0)).toHaveLength(TASTE_LIMIT);
  });

  it('a work never lists itself as related', () => {
    const s = open(empty, 1, ['a'], { related: [{ url: `${SITE}1/`, title: 'me' }] });
    expect(s.works[workKey(`${SITE}1/`)].related).toEqual([]);
  });
});

describe('limits and repair', () => {
  it('keeps at most WORKS_MAX works (oldest dropped) and SEEN_MAX related works', () => {
    let s = empty;
    for (let i = 0; i < WORKS_MAX + 5; i++) {
      s = open(s, i, [], { related: [{ url: `${SITE}r${i}a/`, title: 'x' }, { url: `${SITE}r${i}b/`, title: 'y' }, { url: `${SITE}r${i}c/`, title: 'z' }] }, T0 + i);
    }
    expect(Object.keys(s.works)).toHaveLength(WORKS_MAX);
    expect(s.works[workKey(`${SITE}0/`)]).toBeUndefined();
    expect(Object.keys(s.seen).length).toBeLessThanOrEqual(SEEN_MAX);
    // The newest related works are the ones kept.
    expect(s.seen[workKey(`${SITE}r${WORKS_MAX + 4}c/`)]).toBeDefined();
  });

  it('repairs whatever storage held', () => {
    expect(repairTaste(null)).toEqual(empty);
    expect(repairTaste('x')).toEqual(empty);
    const fixed = repairTaste({
      works: {
        bad: 3,
        nourl: { title: 'x' },
        ok: { url: `${SITE}1/`, title: 5, tags: ['a', 3, ''], cvs: 'x', related: null, openedAt: -1, finishes: 2.7, armed: 'yes', played: true },
      },
      seen: { s: { url: `${SITE}2/`, title: 'two' }, t: { title: 'no url' } },
    });
    expect(Object.keys(fixed.works)).toEqual(['ok']);
    expect(fixed.works.ok).toMatchObject({ title: '', tags: ['a'], cvs: [], related: [], openedAt: 0, finishes: 2, armed: true, played: true });
    expect(Object.keys(fixed.seen)).toEqual(['s']);
    // A repaired state still works with every function.
    expect(() => tastePicks(fixed, none, noFavs, T0)).not.toThrow();
  });
});
