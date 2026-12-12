// Sort and page addresses (D65): built by the app, never taken from the site's sort links, so a
// words + tags search can't lose its tags. Checked against the person's saved pages.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseItem, parseListing } from '../parse';
import { pageOf, pageUrl, sortOf, sortOptionsFrom, sortUrl } from '../sort';

const read = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
const HOME = 'https://japaneseasmr.com/';
const TWIN = '%E3%83%84%E3%82%A4%E3%83%B3'; // ツイン, as the site encodes it
const POP_MONTH = { key: 'popular', period: 'month' } as const;

describe('sortUrl: every search word and tag is kept', () => {
  it.each([
    ['1 tag', `${HOME}tag/pure-love/`, `${HOME}tag/pure-love/?orderby=post_views&order=desc&date=month`],
    ['2 tags', `${HOME}tag/pure-love+whispering/`, `${HOME}tag/pure-love+whispering/?orderby=post_views&order=desc&date=month`],
    ['words', `${HOME}?s=${TWIN}`, `${HOME}?s=${TWIN}&orderby=post_views&order=desc&date=month`],
    ['words + tag', `${HOME}?s=${TWIN}&tag=pure-love`, `${HOME}?s=${TWIN}&tag=pure-love&orderby=post_views&order=desc&date=month`],
    ['words + 2 tags', `${HOME}?s=%E8%80%B3&tag=pure-love+whispering`, `${HOME}?s=%E8%80%B3&tag=pure-love+whispering&orderby=post_views&order=desc&date=month`],
    ['home', HOME, `${HOME}?orderby=post_views&order=desc&date=month`],
  ])('%s', (_name, from, to) => {
    expect(sortUrl(from, POP_MONTH)).toBe(to);
  });

  it('matches the links the site itself writes on tag, multi-tag and search pages', () => {
    // tag.html / tags.html / search.html carry these exact links in their sort bars.
    expect(sortUrl(`${HOME}tag/pure-love/`, { key: 'popular', period: 'year' })).toBe(`${HOME}tag/pure-love/?orderby=post_views&order=desc&date=year`);
    expect(sortUrl(`${HOME}tag/pure-love+whispering/`, { key: 'popular', period: 'all' })).toBe(`${HOME}tag/pure-love+whispering/?orderby=post_views&order=desc`);
    expect(sortUrl(`${HOME}tag/pure-love/`, { key: 'random' })).toBe(`${HOME}tag/pure-love/?orderby=rand`);
    expect(sortUrl(`${HOME}?s=${TWIN}`, { key: 'popular', period: 'all' })).toBe(`${HOME}?s=${TWIN}&orderby=post_views&order=desc`);
  });

  it('replaces the old order and drops the page, keeping percent-encoded tags as they are', () => {
    const slug = '%e3%83%a9%e3%83%96%e3%83%a9%e3%83%96';
    const sorted = `${HOME}tag/${slug}+kissing/page/3/?orderby=rand`;
    expect(sortUrl(sorted, { key: 'comments', period: 'week' })).toBe(`${HOME}tag/${slug}+kissing/?orderby=comment_count&order=desc&date=week`);
    expect(sortUrl(`${HOME}page/4/?s=${TWIN}&tag=pure-love&orderby=post_views&order=desc&date=year`, { key: 'recent' })).toBe(
      `${HOME}?s=${TWIN}&tag=pure-love`,
    );
    expect(sortUrl(`${HOME}?s=${TWIN}&tag=pure-love#top`, { key: 'oldest' })).toBe(`${HOME}?s=${TWIN}&tag=pure-love&orderby=date&order=asc`);
  });

  it('never throws on a bad address', () => {
    expect(sortUrl('not a url', POP_MONTH)).toBe('not a url');
    expect(sortUrl('javascript:alert(1)', POP_MONTH)).toBe('javascript:alert(1)');
    expect(sortOf('not a url')).toEqual({ key: 'recent' });
    expect(pageUrl('nope', 2)).toBe('nope');
    expect(pageOf('nope')).toBe(1);
  });

  it('an unknown period falls back to all time instead of sending something the site never offers', () => {
    expect(sortUrl(`${HOME}tag/a/`, { key: 'popular', period: 'decade' as never })).toBe(`${HOME}tag/a/?orderby=post_views&order=desc`);
  });
});

describe('sortOf', () => {
  it.each([
    [`${HOME}tag/a/`, { key: 'recent' }],
    [`${HOME}tag/a/?order=desc`, { key: 'recent' }],
    [`${HOME}tag/a/?orderby=post_views&order=desc&date=month`, { key: 'popular', period: 'month' }],
    [`${HOME}tag/a/?orderby=post_views&order=desc`, { key: 'popular', period: 'all' }],
    [`${HOME}?orderby=comment_count&order=desc&date=2_weeks`, { key: 'comments', period: '2_weeks' }],
    [`${HOME}?orderby=rand`, { key: 'random' }],
    [`${HOME}?orderby=date&order=asc`, { key: 'oldest' }],
    [`${HOME}?orderby=title&order=asc`, { key: 'title' }],
  ])('%s', (url, choice) => {
    expect(sortOf(url)).toEqual(choice);
  });

  it('round-trips every choice', () => {
    for (const c of [{ key: 'popular', period: 'week' }, { key: 'comments', period: 'all' }, { key: 'random' }, { key: 'oldest' }, { key: 'title' }, { key: 'recent' }] as const) {
      expect(sortOf(sortUrl(`${HOME}?s=x&tag=a+b`, c))).toEqual(c);
    }
  });
});

describe('pageUrl: page 2 keeps the search, the tags and the order', () => {
  it.each([
    [`${HOME}tag/pure-love+whispering/`, `${HOME}tag/pure-love+whispering/page/2/`],
    [`${HOME}?s=${TWIN}&tag=pure-love`, `${HOME}page/2/?s=${TWIN}&tag=pure-love`],
    [`${HOME}?s=${TWIN}&tag=pure-love&orderby=post_views&order=desc`, `${HOME}page/2/?s=${TWIN}&tag=pure-love&orderby=post_views&order=desc`],
    [`${HOME}tag/a/page/2/?orderby=post_views&order=desc&date=year`, `${HOME}tag/a/page/2/?orderby=post_views&order=desc&date=year`],
  ])('%s', (from, to) => {
    expect(pageUrl(from, 2)).toBe(to);
  });

  it('matches the site’s own next links on the saved pages', () => {
    expect(parseListing(read('tags.html'), `${HOME}tag/pure-love+whispering/`).nextPage).toBe(pageUrl(`${HOME}tag/pure-love+whispering/`, 2));
    expect(parseListing(read('wordandtag.html'), `${HOME}?s=${TWIN}&tag=pure-love`).nextPage).toBe(pageUrl(`${HOME}?s=${TWIN}&tag=pure-love`, 2));
  });

  it('reads the page number', () => {
    expect(pageOf(`${HOME}tag/a/page/7/?orderby=rand`)).toBe(7);
    expect(pageOf(`${HOME}tag/a/`)).toBe(1);
    expect(pageOf(`${HOME}?paged=3`)).toBe(3);
    expect(pageUrl(`${HOME}tag/a/page/7/`, 1)).toBe(`${HOME}tag/a/`);
  });
});

describe('sort options read from the saved pages', () => {
  const TAG_OPTIONS = [
    { key: 'recent', periods: [] },
    { key: 'popular', periods: ['month', 'year', 'all'] },
    { key: 'random', periods: [] },
  ];

  it.each([
    ['tag.html', `${HOME}tag/pure-love/`],
    ['tags.html', `${HOME}tag/pure-love+whispering/`],
    ['category-p1.html', `${HOME}tag/lovey-dovey/`],
    ['search.html', `${HOME}?s=${TWIN}`],
    ['wordandtag.html', `${HOME}?s=${TWIN}&tag=pure-love`],
  ])('%s offers popular (month / year / all time), recent and random', (name, url) => {
    expect(parseListing(read(name), url).sorts).toEqual(TAG_OPTIONS);
  });

  it('the home page offers what its menu lists, comments included', () => {
    expect(parseListing(read('home.html'), HOME).sorts).toEqual([
      { key: 'recent', periods: [] },
      { key: 'popular', periods: ['recent', 'week', 'month', '6_months', 'year', 'all'] },
      { key: 'comments', periods: ['week', '2_weeks', 'month', '6_months', 'year', 'all'] },
      { key: 'oldest', periods: [] },
      { key: 'title', periods: [] },
    ]);
  });

  it('a page with no sort bar offers nothing (no row is shown)', () => {
    const page = '<html><body><ul class="site-archive-posts"></ul></body></html>';
    expect(parseListing(page, `${HOME}category/x/`).sorts).toBeUndefined();
    expect(sortOptionsFrom([])).toEqual([]);
    expect(sortOptionsFrom(['https://japaneseasmr.com/tag/a/'])).toEqual([]);
  });
});

describe('More Like This', () => {
  it('reads the four related works with their thumbnails, never the item itself', () => {
    const it2 = parseItem(read('item-2.html'), `${HOME}153114/`);
    expect(it2.related).toHaveLength(4);
    expect(it2.related![0]).toEqual({ title: 'マゾ狩り塾講師', url: `${HOME}139923/`, thumb: 'https://pic.weeabo0.xyz/RJ01199383_img_main.jpg' });
    for (const r of it2.related!) expect(r.url).not.toBe(`${HOME}153114/`);
    const it1 = parseItem(read('item-1.html'), `${HOME}152833/`);
    expect(it1.related!.map((r) => r.url)).toEqual([`${HOME}145468/`, `${HOME}147823/`, `${HOME}114260/`, `${HOME}150840/`]);
  });

  it('an item page without the box has no related works (and still parses)', () => {
    const page = '<html><head><title>T</title></head><body><h1 class="entry-title">T</h1><source src="https://v.weeab0o.xyz/RJ1.m3u8"></body></html>';
    expect(parseItem(page, `${HOME}1/`).related).toBeUndefined();
  });
});
