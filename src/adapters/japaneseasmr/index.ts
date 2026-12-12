import { catalogRequiresWebView, parseError } from '../../errors';
import type { SiteAdapter } from '../types';
import {
  compactPage,
  parseComments,
  parseItem,
  parseListing,
  parseMenu,
} from './parse';
import {
  JAPANESE_ASMR_ITEM_CACHE_TTL_MS,
  JAPANESE_ASMR_LISTING_CACHE_TTL_MS,
  JAPANESE_ASMR_POLICY,
} from './policy';
import { pageOf, pageUrl, sortOf, sortUrl } from './sort';

const BASE_URL = 'https://japaneseasmr.com/';

/** `/tag/<slug>/` → slug, kept percent-encoded exactly as the site writes it. */
export function tagSlug(url: string): string | undefined {
  try {
    const u = new URL(url);
    const m = /^\/tag\/([^/+]+)\/?$/.exec(u.pathname);
    return m ? m[1].toLowerCase() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Stacked tags, as the site documents: `/tag/a+b/` lists works with every tag. With a query too,
 * WordPress's own `?s=…&tag=a+b` (same AND rule) is used. Exclusions ("-2020") stay in the query;
 * the site's search handles them.
 */
export function tagsUrl(slugs: string[], query?: string): string {
  const list = slugs.map((s) => s.toLowerCase()).join('+');
  const q = query?.trim();
  return q ? `${BASE_URL}?s=${encodeURIComponent(q)}&tag=${list}` : `${BASE_URL}tag/${list}/`;
}
const ALLOWED_HOSTS = ['japaneseasmr.com', 'www.japaneseasmr.com', 'challenges.cloudflare.com'];

const japaneseasmr: SiteAdapter = {
  id: 'japaneseasmr',
  matches(url) {
    try {
      const parsed = new URL(url);
      return ALLOWED_HOSTS.slice(0, 2).includes(parsed.hostname.toLowerCase());
    } catch {
      return false;
    }
  },
  policy: JAPANESE_ASMR_POLICY,
  headers: () => ({ Referer: BASE_URL }),
  catalog: {
    homeUrl: BASE_URL,
    searchUrl: (query) => `${BASE_URL}?s=${encodeURIComponent(query)}`,
    tagSlug,
    tagsUrl,
    sortUrl,
    sortOf,
    pageUrl,
    pageOf,
    allowedHosts: ALLOWED_HOSTS,
    listingCacheTtlMs: JAPANESE_ASMR_LISTING_CACHE_TTL_MS,
    itemCacheTtlMs: JAPANESE_ASMR_ITEM_CACHE_TTL_MS,
    parseMenu,
    parseListing,
    parseItem,
    parseComments,
    compactPage,
  },
  async resolve(url, ctx) {
    if (ctx.transport !== 'webview') throw catalogRequiresWebView();

    const response = await ctx.net.get(url, {
      headers: { Referer: BASE_URL },
      session: ctx.session,
      cache: true,
      bypassCache: ctx.bypassCache,
      policy: JAPANESE_ASMR_POLICY,
    });
    if (response.text == null) throw parseError('This site changed; the adapter needs an update.');

    const item = parseItem(response.text, response.url || url);
    return {
      title: item.title,
      mediaUrl: item.mediaUrl,
      ...(item.chapters ? { chapters: item.chapters } : {}),
    };
  },
};

export default japaneseasmr;
