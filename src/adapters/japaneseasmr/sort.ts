// List order and page addresses for japaneseasmr.com (D65). Pure, no requests.
//
// The app builds every sorted / paged address itself instead of following the site's sort links:
// on a words + tags search the site's own sort links drop the tags (wordandtag.html), so a sort
// built from them would quietly widen the search. Building from the current address keeps every
// search word and tag. Formats match the site's own links (fixtures tag.html, tags.html,
// search.html, wordandtag.html), and the person checked words + tags + sort in their browser.
//
// Query strings are handled as raw text: tag slugs are already percent-encoded by the site
// (`%e3%83%a9…`), and re-encoding them through URLSearchParams would turn `%` into `%25`.

import type { SortChoice, SortKey, SortOption, SortPeriod } from '../types';

/** Display order of the sorts and the periods. */
export const SORT_KEYS: readonly SortKey[] = ['recent', 'popular', 'comments', 'random', 'oldest', 'title'];
export const SORT_PERIODS: readonly SortPeriod[] = ['recent', 'week', '2_weeks', 'month', '6_months', 'year', 'all'];

/** Rankings: the only sorts with a period. */
export const isRanking = (key: SortKey) => key === 'popular' || key === 'comments';

/** Query keys that belong to the order or the page, never to the search itself. */
const ORDER_KEYS = new Set(['orderby', 'order', 'date', 'paged']);

interface Parts {
  /** Scheme + host + path, without `/page/N/`, always ending in `/`. */
  base: string;
  /** Raw `key=value` pairs (not decoded), in their original order. */
  pairs: string[];
  /** Page number from `/page/N/` or `paged=N`, else 1. */
  page: number;
}

const keyOf = (pair: string) => pair.split('=')[0].toLowerCase();
const valueOf = (pairs: string[], key: string) => {
  const p = pairs.find((x) => keyOf(x) === key);
  return p == null ? undefined : p.slice(p.indexOf('=') + 1 || p.length).toLowerCase();
};

function split(url: string): Parts | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
  const noHash = url.split('#')[0];
  const q = noHash.indexOf('?');
  let path = q < 0 ? noHash : noHash.slice(0, q);
  const pairs = q < 0 ? [] : noHash.slice(q + 1).split('&').filter((p) => p.length > 0 && keyOf(p).length > 0);
  let page = 1;
  const m = /\/page\/(\d+)\/?$/i.exec(path);
  if (m) {
    page = Number(m[1]);
    path = path.slice(0, m.index) + '/';
  }
  const paged = Number(valueOf(pairs, 'paged'));
  if (Number.isInteger(paged) && paged > 1) page = paged;
  if (!path.endsWith('/')) path += '/';
  return { base: path, pairs, page: Number.isInteger(page) && page > 0 ? page : 1 };
}

function join(base: string, pairs: string[]): string {
  return pairs.length ? `${base}?${pairs.join('&')}` : base;
}

/** The query pairs for an order. 'recent' is the site's default order: no parameters. */
function orderPairs(choice: SortChoice): string[] {
  const period = choice.period && SORT_PERIODS.includes(choice.period) ? choice.period : 'all';
  const window = period === 'all' ? [] : [`date=${period}`];
  switch (choice.key) {
    case 'popular':
      return ['orderby=post_views', 'order=desc', ...window];
    case 'comments':
      return ['orderby=comment_count', 'order=desc', ...window];
    case 'random':
      return ['orderby=rand'];
    case 'oldest':
      return ['orderby=date', 'order=asc'];
    case 'title':
      return ['orderby=title', 'order=asc'];
    default:
      return [];
  }
}

/**
 * The same list in another order, from page 1. Search words (`s=`), tags (`tag=` or the
 * `/tag/a+b/` path) and any other filter stay exactly as they were.
 */
export function sortUrl(url: string, choice: SortChoice): string {
  const p = split(url);
  if (!p) return url;
  const kept = p.pairs.filter((x) => !ORDER_KEYS.has(keyOf(x)));
  return join(p.base, [...kept, ...orderPairs(choice)]);
}

/** The order an address asks for (the site's default when it says nothing). */
export function sortOf(url: string): SortChoice {
  const p = split(url);
  if (!p) return { key: 'recent' };
  const orderby = valueOf(p.pairs, 'orderby');
  const order = valueOf(p.pairs, 'order');
  const date = valueOf(p.pairs, 'date') as SortPeriod | undefined;
  const period: SortPeriod = date && SORT_PERIODS.includes(date) ? date : 'all';
  switch (orderby) {
    case 'post_views':
      return { key: 'popular', period };
    case 'comment_count':
      return { key: 'comments', period };
    case 'rand':
      return { key: 'random' };
    case 'title':
      return { key: 'title' };
    case 'date':
      return order === 'asc' ? { key: 'oldest' } : { key: 'recent' };
    default:
      return { key: 'recent' };
  }
}

/** Page n of the same list: `/…/page/n/` + the same search, tags and order (the site's format). */
export function pageUrl(url: string, n: number): string {
  const p = split(url);
  if (!p || !Number.isInteger(n) || n < 1) return url;
  const kept = p.pairs.filter((x) => keyOf(x) !== 'paged');
  return join(n > 1 ? `${p.base}page/${n}/` : p.base, kept);
}

export const pageOf = (url: string): number => split(url)?.page ?? 1;

/** Turn the sort links a page shows into options, in display order. Unknown links are ignored. */
export function sortOptionsFrom(links: readonly string[]): SortOption[] {
  const periods = new Map<SortKey, Set<SortPeriod>>();
  for (const link of links) {
    const choice = sortOf(link);
    // A link that sorts nothing isn't an option unless it's the explicit "Recent" link.
    const p = split(link);
    if (choice.key === 'recent' && !(p && p.pairs.some((x) => ORDER_KEYS.has(keyOf(x))))) continue;
    if (!periods.has(choice.key)) periods.set(choice.key, new Set());
    if (isRanking(choice.key)) periods.get(choice.key)!.add(choice.period ?? 'all');
  }
  // Newest first is every list's default order, so it's always on offer once a list can be sorted.
  if (periods.size > 0 && !periods.has('recent')) periods.set('recent', new Set());
  return SORT_KEYS.filter((k) => periods.has(k)).map((key) => ({
    key,
    periods: SORT_PERIODS.filter((per) => periods.get(key)!.has(per)),
  }));
}
