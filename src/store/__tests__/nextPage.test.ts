// "Load more" addresses (D65): built from the list that was asked for, only ever forward, never
// for a shuffle, never off the site. Uses the real japaneseasmr adapter; no request is made.

import { listSortOf, listSortUrl, nextPageOf } from '../catalog';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) },
}));
jest.mock('../../site', () => {
  const adapter = jest.requireActual('../../adapters/japaneseasmr').default;
  return {
    catalogAdapter: adapter,
    bridge: { isSiteUrl: (u: string) => /^https:\/\/(www\.)?japaneseasmr\.com\//.test(u) },
    siteNet: {},
    openCheck: jest.fn(),
  };
});
jest.mock('../taste', () => ({ tasteOpened: jest.fn() }));
jest.mock('../library', () => ({ library: { get: () => ({ items: [] }) }, addItem: jest.fn(), updateItem: jest.fn() }));


const H = 'https://japaneseasmr.com/';

describe('nextPageOf', () => {
  it('keeps the words, the tags and the order on page 2', () => {
    const list = `${H}?s=%E3%83%84&tag=pure-love+whispering&orderby=post_views&order=desc&date=year`;
    expect(nextPageOf(list, `${H}page/2/?s=%E3%83%84`)).toBe(`${H}page/2/?s=%E3%83%84&tag=pure-love+whispering&orderby=post_views&order=desc&date=year`);
  });

  it('goes forward from the page being shown', () => {
    expect(nextPageOf(`${H}tag/a/page/2/`, `${H}tag/a/page/3/`)).toBe(`${H}tag/a/page/3/`);
  });

  it('never goes back or repeats a page (no loops)', () => {
    expect(nextPageOf(`${H}tag/a/page/3/`, `${H}tag/a/page/3/`)).toBeUndefined();
    expect(nextPageOf(`${H}tag/a/page/3/`, `${H}tag/a/page/2/`)).toBeUndefined();
    expect(nextPageOf(`${H}tag/a/page/3/`, `${H}tag/a/`)).toBeUndefined();
  });

  it('no next page for a shuffle, or when the site gives none', () => {
    expect(nextPageOf(`${H}tag/a/?orderby=rand`, `${H}tag/a/page/2/?orderby=rand`)).toBeUndefined();
    expect(nextPageOf(`${H}tag/a/`, undefined)).toBeUndefined();
  });

  it('the sort helpers go through the adapter', () => {
    expect(listSortUrl(`${H}tag/a+b/`, { key: 'popular', period: 'month' })).toBe(`${H}tag/a+b/?orderby=post_views&order=desc&date=month`);
    expect(listSortOf(`${H}tag/a/?orderby=rand`)).toEqual({ key: 'random' });
  });
});
