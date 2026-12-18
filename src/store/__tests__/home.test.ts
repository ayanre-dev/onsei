import { type Candidate, MIX_SIZE, SHOWN_MAX, homePool, pickMix, rememberShown } from '../homeMath';
import { type TasteState, noteOpened, noteProgress, workKey } from '../tasteMath';

const DAY = 86_400_000;
const T0 = 1_800_000_000_000;
const SITE = 'https://japaneseasmr.com/';
const u = (id: number | string) => `${SITE}${id}/`;
const k = (id: number | string) => workKey(u(id));
const empty: TasteState = { works: {}, seen: {} };
const noFavs = { tags: new Set<string>(), cvs: new Set<string>(), circles: new Set<string>() };
const none = new Set<string>();

const open = (s: TasteState, id: number, related: number[] = [], at = T0) =>
  noteOpened(s, u(id), { title: `W${id}`, tags: [], cvs: [], related: related.map((r) => ({ url: u(r), title: `R${r}` })) }, at);
const listen = (s: TasteState, id: number, pos: number, at = T0) => noteProgress(s, u(id), pos, 3600, at, { title: `W${id}` });
const pool = (s: TasteState, now = T0, saved: number[] = [], exclude = none) =>
  homePool(s, saved.map((id) => ({ url: u(id), title: `S${id}` })), new Set(saved.map(k)), noFavs, now, exclude);
const kinds = (p: Candidate[]) => Object.fromEntries(p.map((c) => [c.key, c.kind]));

/** Repeatable random numbers. */
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const many = (n: number, kind: Candidate['kind'] = 'similar'): Candidate[] =>
  Array.from({ length: n }, (_, i) => ({ key: `${kind}${i}`, kind, url: u(i), title: `${i}`, weight: 1 }));

describe('homePool', () => {
  it('is empty when nothing is known', () => expect(pool(empty)).toEqual([]));

  it('one listened work is enough: its related works are suggested', () => {
    const p = pool(listen(open(empty, 1, [100, 101]), 1, 1000));
    expect(kinds(p)).toMatchObject({ [k(100)]: 'similar', [k(101)]: 'similar' });
  });

  it('saved works that are not finished are suggested, even with nothing learned', () => {
    expect(kinds(pool(empty, T0, [5]))).toEqual({ [k(5)]: 'saved' });
    expect(kinds(pool(listen(empty, 5, 3000), T0, [5]))).toEqual({});
  });

  it('a finished work comes back only after two weeks', () => {
    const s = listen(open(empty, 1), 1, 3000);
    expect(pool(s, T0 + 13 * DAY)).toEqual([]);
    expect(kinds(pool(s, T0 + 15 * DAY))).toEqual({ [k(1)]: 'again' });
  });

  it('leaves out skipped works, what only they point to, and excluded works', () => {
    const skipped = listen(open(empty, 1, [100]), 1, 40);
    expect(pool(skipped, T0 + 4 * DAY)).toEqual([]);
    const liked = listen(open(empty, 1, [100, 101]), 1, 1000);
    expect(kinds(pool(liked, T0, [], new Set([k(100)])))[k(100)]).toBeUndefined();
  });

  it('lists a work once', () => {
    let s = listen(open(empty, 1, [100]), 1, 1000);
    s = listen(open(s, 2, [100]), 2, 1000);
    const keys = pool(s, T0, [100]).map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('pickMix', () => {
  it('the next mix shares nothing with the last while there is enough left', () => {
    const all = many(40);
    const rnd = seeded(7);
    let shown: string[] = [];
    const seen = new Set<string>();
    for (let round = 0; round < 4; round++) {
      const mix = pickMix(all, shown, rnd);
      expect(mix).toHaveLength(MIX_SIZE);
      mix.forEach((p) => {
        expect(seen.has(p.key)).toBe(false);
        seen.add(p.key);
      });
      shown = rememberShown(shown, mix);
    }
    // All 40 were shown: the first ones come round again instead of an empty row.
    expect(pickMix(all, shown, rnd)).toHaveLength(MIX_SIZE);
  });

  it('a small pool still fills what it can, without repeats', () => {
    const mix = pickMix(many(4), ['similar0', 'similar1', 'similar2', 'similar3'], seeded(3));
    expect(mix.map((p) => p.key).sort()).toEqual(['similar0', 'similar1', 'similar2', 'similar3']);
  });

  it('a big group cannot crowd out the others', () => {
    const mix = pickMix([...many(500), ...many(5, 'fit'), ...many(5, 'saved'), ...many(5, 'again')], [], seeded(11));
    const n = (kind: string) => mix.filter((p) => p.kind === kind).length;
    expect(n('fit')).toBeGreaterThanOrEqual(4);
    expect(n('saved')).toBeGreaterThanOrEqual(2);
    expect(n('again')).toBeGreaterThanOrEqual(1);
  });

  it('topping up keeps the row as it is and adds behind it', () => {
    const first = pickMix(many(3), [], seeded(5));
    const more = pickMix(many(30), rememberShown([], first), seeded(6), MIX_SIZE, first);
    expect(more.slice(0, 3)).toEqual(first);
    expect(more).toHaveLength(MIX_SIZE);
    expect(new Set(more.map((p) => p.key)).size).toBe(MIX_SIZE);
  });

  it('remembers a limited number of shown works, newest last', () => {
    const mix = pickMix(many(10), [], seeded(2));
    const shown = rememberShown(Array.from({ length: SHOWN_MAX }, (_, i) => `old${i}`), mix);
    expect(shown).toHaveLength(SHOWN_MAX);
    expect(shown.slice(-10)).toEqual(mix.map((p) => p.key));
  });
});
