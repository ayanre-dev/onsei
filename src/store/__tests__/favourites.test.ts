import { FAV_MAX, chipOrder, isFav, plainSlug, repairFavourites, toggleFav } from '../favouritesMath';

const cv = { kind: 'cv' as const, key: '高野麻里佳', label: '高野麻里佳', url: 'https://japaneseasmr.com/tag/x/' };
const tag = { kind: 'tag' as const, key: 'pure-love', label: 'Pure Love', url: 'https://japaneseasmr.com/tag/pure-love/' };
const circle = { kind: 'circle' as const, key: 'japaneseasmr.com/category/c/', label: 'Circle', url: 'https://japaneseasmr.com/category/c/' };

describe('favourites', () => {
  it('toggles on and off, newest first, no duplicates', () => {
    let l = toggleFav([], tag, 1);
    l = toggleFav(l, cv, 2);
    expect(l.map((f) => f.key)).toEqual(['高野麻里佳', 'pure-love']);
    expect(isFav(l, 'tag', 'pure-love')).toBe(true);
    l = toggleFav(l, tag, 3);
    expect(isFav(l, 'tag', 'pure-love')).toBe(false);
    expect(l).toHaveLength(1);
  });

  it('the same key in two kinds is two favourites', () => {
    const l = toggleFav(toggleFav([], tag, 1), { ...tag, kind: 'cv' }, 2);
    expect(l).toHaveLength(2);
  });

  it('is capped', () => {
    let l = [] as ReturnType<typeof toggleFav>;
    for (let i = 0; i < FAV_MAX + 20; i++) l = toggleFav(l, { ...tag, key: `t${i}` }, i);
    expect(l).toHaveLength(FAV_MAX);
    expect(l[0].key).toBe(`t${FAV_MAX + 19}`);
  });

  it('chips: voice actors, then tags, then circles; newest first in each', () => {
    const l = [
      { ...tag, addedAt: 5 },
      { ...circle, addedAt: 9 },
      { ...cv, addedAt: 1 },
      { ...tag, key: 'b', addedAt: 7 },
    ];
    expect(chipOrder(l).map((f) => f.key)).toEqual(['高野麻里佳', 'b', 'pure-love', circle.key]);
  });

  it('repairs whatever storage held', () => {
    expect(repairFavourites(null)).toEqual([]);
    expect(repairFavourites('x')).toEqual([]);
    expect(repairFavourites({})).toEqual([]);
    const fixed = repairFavourites([
      null,
      7,
      { kind: 'nope', key: 'a', url: 'u' },
      { kind: 'tag', key: '', url: 'u' },
      { kind: 'tag', key: 'a', url: 'u', label: '  ', addedAt: 'x' },
      { kind: 'tag', key: 'a', url: 'u2', label: 'dup' },
      { kind: 'cv', key: 'b', url: 'u', label: 'B', addedAt: 3 },
    ]);
    expect(fixed).toEqual([
      { kind: 'tag', key: 'a', label: 'a', url: 'u', addedAt: 0 },
      { kind: 'cv', key: 'b', label: 'B', url: 'u', addedAt: 3 },
    ]);
  });

  it('plainSlug decodes and lower-cases, and survives a broken encoding', () => {
    expect(plainSlug('%E3%83%A9')).toBe('ラ');
    expect(plainSlug('Pure-Love')).toBe('pure-love');
    expect(plainSlug('%E3%8')).toBe('%e3%8');
  });
});
