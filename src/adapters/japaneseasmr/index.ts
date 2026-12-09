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

const BASE_URL = 'https://japaneseasmr.com/';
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
