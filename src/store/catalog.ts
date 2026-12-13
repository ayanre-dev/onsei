// What the Browse and Item screens call. One page request per user action, always via siteNet.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  CatalogComments,
  CatalogItem,
  CatalogLink,
  CatalogListing,
  CatalogMenuEntry,
  SortChoice,
  SortKey,
  SortOption,
  SortPeriod,
} from '../adapters/types';
import { AppError } from '../errors';
import { USER_AGENT } from '../net/headers';
import { bridge, catalogAdapter, openCheck, siteNet } from '../site';
import { rememberTags } from './tags';
import { taste, tasteKnows, tasteOpened, tasteProgress } from './taste';
import { statsBackfill, statsKnows, statsOpened } from './stats';
import type { Item } from '../types';
import { addItem, library, updateItem } from './library';

export type { CatalogComments, CatalogItem, CatalogLink, CatalogListing, CatalogMenuEntry, SortChoice, SortKey, SortOption, SortPeriod };

/** Set when the device is offline and a saved copy was shown instead (ms it was saved; 0 = unknown). */
export interface Offline {
  offlineCopy?: number;
}

export interface LoadOpts {
  /** Pull-to-refresh: skip a fresh cache entry. */
  refresh?: boolean;
  /** A following page of a list: don't use a saved copy older than the list's first page (D56). */
  savedAfter?: number;
  signal?: AbortSignal;
}

function need() {
  if (!catalogAdapter) throw new AppError('catalog', 'No site with a catalog is configured.');
  return catalogAdapter;
}

async function page(url: string, opts: LoadOpts): Promise<{ html: string; url: string; savedAt: number } & Offline> {
  const a = need();
  // Only the site's own pages, whatever a screen or a link handed us: nothing is queued otherwise.
  if (!bridge.isSiteUrl(url)) throw new AppError('catalog', 'Only the site’s own pages can be opened here.');
  const res = await siteNet.get(url, {
    headers: a.headers?.() ?? {},
    cache: true,
    bypassCache: opts.refresh,
    ...(opts.savedAfter != null ? { savedAfter: opts.savedAfter } : {}),
    // Offline: show the copy saved the last time this page was opened. Costs no request.
    staleIfOffline: true,
    signal: opts.signal,
    policy: a.policy,
  });
  if (res.text == null) throw new AppError('parse', 'This site changed; the adapter needs an update.');
  // When this copy of the page was downloaded: now, or when the saved copy was made.
  const savedAt = res.fromCache ? res.savedAt ?? 0 : Date.now();
  return { html: res.text, url: res.url || url, savedAt, ...(res.stale ? { offlineCopy: res.savedAt ?? 0 } : {}) };
}

export const hasCatalog = () => catalogAdapter != null;
/** A page of the catalog site (it has an item screen), as opposed to a pasted direct audio link. */
export const isCatalogPage = (url: string) => catalogAdapter?.matches(url) ?? false;
export const homeUrl = () => need().catalog.homeUrl;
export const searchUrl = (q: string) => need().catalog.searchUrl(q);
export const siteName = () => (catalogAdapter ? new URL(catalogAdapter.catalog.homeUrl).hostname : '');

/** Headers for thumbnails: the app's one fixed UA (§2.6) and the site's Referer (the image host requires it). */
export const thumbHeaders = (): Record<string, string> => ({
  'User-Agent': USER_AGENT,
  ...(catalogAdapter?.headers?.() ?? {}),
});

/**
 * Parse a page; if it can't be parsed, forget the saved copy so a bad copy can never stick (the
 * next open loads the page again instead of failing from the cache for hours).
 */
function parsed<T>(url: string, p: { url: string }, parse: () => T): T {
  try {
    return parse();
  } catch (e) {
    siteNet.forget(url);
    if (p.url !== url) siteNet.forget(p.url);
    throw e;
  }
}

/**
 * Bump when a build may have saved pages that later builds can't read. The first launch of a build
 * with a new number drops every saved page once (no request; pages load again as they're opened).
 * 2: the 2026-12-09 build read pages before the site finished building them.
 */
const PAGE_CACHE_VERSION = '2';
const PAGE_CACHE_VERSION_KEY = 'onsei:site:pageCacheVersion';

export async function purgeOldSavedPages(): Promise<void> {
  try {
    if ((await AsyncStorage.getItem(PAGE_CACHE_VERSION_KEY)) === PAGE_CACHE_VERSION) return;
    siteNet.clearCache();
    await AsyncStorage.setItem(PAGE_CACHE_VERSION_KEY, PAGE_CACHE_VERSION);
  } catch {
    // storage unavailable: nothing to purge
  }
}

/**
 * Builds before the ad fix could store a video ad (`.mp4`) as a site item's audio link (item-2.html).
 * Forget those links at startup, so the item is read again from its page instead of probing the ad.
 * Site audio is HLS; no request is made here.
 */
export function forgetAdMediaLinks(): void {
  const isAd = (url: string) => {
    try {
      return /\.mp4$/i.test(new URL(url).pathname);
    } catch {
      return false;
    }
  };
  const stale = library.get().items.filter((i) => i.mediaUrl && isCatalogPage(i.url) && isAd(i.mediaUrl));
  for (const i of stale) updateItem(i.id, { mediaUrl: undefined, totalLength: undefined });
}

/**
 * Works saved or played before taste learning existed (D64) only have a title and an audio link in
 * the library. Learn their tags, voice actors and circle from the copy of their page already saved
 * on the phone: zero requests (a work without a saved copy waits until its page is opened). Works
 * already learned are skipped, so later launches do almost nothing. One work per short pause, after
 * the app is up, so startup and scrolling never stall.
 */
export async function learnFromSavedPages(): Promise<number> {
  const a = catalogAdapter;
  if (!a) return 0;
  const s = library.get();
  const wanted = new Set([...s.playlists.flatMap((p) => p.itemIds), ...s.recent]);
  const todo = s.items.filter((i) => wanted.has(i.id) && isCatalogPage(i.url) && (!tasteKnows(i.url) || !statsKnows(i.url)));
  let learned = 0;
  for (const it of todo) {
    await new Promise((r) => setTimeout(r, 40));
    try {
      const saved = siteNet.savedPage(it.url);
      if (!saved) continue;
      const parsedItem = a.catalog.parseItem(saved.text, it.url);
      // Dated when the page was saved (or added), so old works fade like anything else.
      const at = saved.savedAt || it.addedAt || Date.now();
      // Names for listening stats (D70); time listened before stats existed isn't known.
      if (!statsKnows(it.url)) statsOpened(it.url, parsedItem, at);
      if (!tasteKnows(it.url)) {
        tasteOpened(it.url, parsedItem, at);
        const pos = library.get().positions[it.id];
        if (pos && pos > 0) tasteProgress(it.url, pos, it.duration, it.title, it.thumb, at);
      }
      learned += 1;
    } catch {
      // An unreadable saved copy is skipped (and is read again when the page is opened).
    }
  }
  // After names were learned from saved pages: old works into listening stats, once (D74).
  const lib = library.get();
  statsBackfill(lib.items, lib.positions, taste.get());
  return learned;
}

/** Settings → "Clear saved pages". */
export const clearSavedPages = () => siteNet.clearCache();

/** A listing page (home, category, search). The menu comes from the same HTML: no extra request. */
export async function loadListing(
  url: string,
  opts: LoadOpts = {},
): Promise<CatalogListing & { menu: CatalogMenuEntry[]; savedAt: number } & Offline> {
  const a = need();
  const p = await page(url, opts);
  const listing = parsed(url, p, () => a.catalog.parseListing(p.html, p.url));
  let menu: CatalogMenuEntry[] = [];
  try {
    menu = a.catalog.parseMenu(p.html);
  } catch {
    // a listing without a menu is still a listing
  }
  const nextPage = nextPageOf(url, listing.nextPage);
  const { nextPage: _siteNext, ...rest } = listing;
  return { ...rest, ...(nextPage ? { nextPage } : {}), menu, savedAt: p.savedAt, ...offlineOf(p) };
}

/**
 * The next page, built from the address that was asked for (same search, tags and order) rather
 * than taken from the page (D65). Only a later page number is accepted, so a list can never loop
 * back on itself; a shuffled list has no next page (page 2 of a new shuffle would repeat or skip).
 */
export function nextPageOf(url: string, siteNext: string | undefined): string | undefined {
  const c = catalogAdapter?.catalog;
  if (!siteNext || !c) return undefined;
  if (c.sortOf?.(url).key === 'random') return undefined;
  if (!c.pageUrl || !c.pageOf) return siteNext;
  const n = c.pageOf(siteNext);
  if (n <= c.pageOf(url)) return undefined;
  const built = c.pageUrl(url, n);
  return bridge.isSiteUrl(built) ? built : undefined;
}

/** The same list in another order (the app builds the address; every word and tag is kept). */
export const listSortUrl = (url: string, choice: SortChoice): string => catalogAdapter?.catalog.sortUrl?.(url, choice) ?? url;
/** The order a list address asks for. */
export const listSortOf = (url: string): SortChoice => catalogAdapter?.catalog.sortOf?.(url) ?? { key: 'recent' };

const offlineOf = (p: Offline): Offline => (p.offlineCopy != null ? { offlineCopy: p.offlineCopy } : {});

export async function loadItemPage(url: string, opts: LoadOpts = {}): Promise<CatalogItem & Offline> {
  const a = need();
  const p = await page(url, opts);
  const item = parsed(url, p, () => a.catalog.parseItem(p.html, p.url));
  rememberTags(item.tags);
  tasteOpened(url, item);
  statsOpened(url, item);
  return { ...item, ...offlineOf(p) };
}

/** One older comment page. Only on a tap ("Older comments"); cached like any page. */
export async function loadComments(url: string, opts: LoadOpts = {}): Promise<CatalogComments & Offline> {
  const a = need();
  const p = await page(url, opts);
  return { ...parsed(url, p, () => a.catalog.parseComments(p.html, p.url)), ...offlineOf(p) };
}

/** Lock-screen artist line (D60): the voice actors, else the circle. */
export function artistOf(it: Pick<CatalogItem, 'cv' | 'cvLinks' | 'circle'>): string | undefined {
  const cvs = it.cvLinks?.map((l) => l.label.trim()).filter(Boolean) ?? [];
  const text = cvs.length ? cvs.join('、') : it.cv?.trim() || it.circle?.trim();
  return text || undefined;
}

/** Save (or refresh) a catalog item in the library with what its page gave us. No request. */
export function saveCatalogItem(pageUrl: string, it: CatalogItem): Item {
  const item = addItem(pageUrl, it.title);
  const patch: Partial<Item> = {
    title: it.title,
    mediaUrl: it.mediaUrl,
    gone: false,
    ...(artistOf(it) ? { artist: artistOf(it) } : {}),
    ...(it.thumb ? { thumb: it.thumb } : {}),
    ...(it.chapters ? { chapters: it.chapters } : {}),
  };
  updateItem(item.id, patch);
  return { ...item, ...patch };
}

/**
 * The person tapped "Complete check": show the in-app browser on that page, wait until they are
 * through, then run the action again exactly once. Never called automatically.
 */
export async function completeCheckThenRetry<T>(err: AppError, retry: () => Promise<T>): Promise<T> {
  await openCheck(err.info.url ?? homeUrl());
  return retry();
}
