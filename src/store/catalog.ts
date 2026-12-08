// What the Browse and Item screens call. One page request per user action, always via siteNet.

import type { CatalogItem, CatalogListing, CatalogMenuEntry } from '../adapters/types';
import { AppError } from '../errors';
import { USER_AGENT } from '../net/headers';
import { catalogAdapter, openCheck, siteNet } from '../site';
import type { Item } from '../types';
import { addItem, updateItem } from './library';

export type { CatalogItem, CatalogListing, CatalogMenuEntry };

export interface LoadOpts {
  /** Pull-to-refresh: skip a fresh cache entry. */
  refresh?: boolean;
  signal?: AbortSignal;
}

function need() {
  if (!catalogAdapter) throw new AppError('catalog', 'No site with a catalog is configured.');
  return catalogAdapter;
}

async function page(url: string, opts: LoadOpts): Promise<{ html: string; url: string }> {
  const a = need();
  const res = await siteNet.get(url, {
    headers: a.headers?.() ?? {},
    cache: true,
    bypassCache: opts.refresh,
    signal: opts.signal,
    policy: a.policy,
  });
  if (res.text == null) throw new AppError('parse', 'This site changed; the adapter needs an update.');
  return { html: res.text, url: res.url || url };
}

export const hasCatalog = () => catalogAdapter != null;
export const homeUrl = () => need().catalog.homeUrl;
export const searchUrl = (q: string) => need().catalog.searchUrl(q);
export const siteName = () => (catalogAdapter ? new URL(catalogAdapter.catalog.homeUrl).hostname : '');

/** Headers for thumbnails: the app's one fixed UA (§2.6) and the site's Referer (the image host requires it). */
export const thumbHeaders = (): Record<string, string> => ({
  'User-Agent': USER_AGENT,
  ...(catalogAdapter?.headers?.() ?? {}),
});

/** A listing page (home, category, search). The menu comes from the same HTML: no extra request. */
export async function loadListing(
  url: string,
  opts: LoadOpts = {},
): Promise<CatalogListing & { menu: CatalogMenuEntry[] }> {
  const a = need();
  const p = await page(url, opts);
  const listing = a.catalog.parseListing(p.html, p.url);
  let menu: CatalogMenuEntry[] = [];
  try {
    menu = a.catalog.parseMenu(p.html);
  } catch {
    // a listing without a menu is still a listing
  }
  return { ...listing, menu };
}

export async function loadItemPage(url: string, opts: LoadOpts = {}): Promise<CatalogItem> {
  const a = need();
  const p = await page(url, opts);
  return a.catalog.parseItem(p.html, p.url);
}

/** Save (or refresh) a catalog item in the library with what its page gave us. No request. */
export function saveCatalogItem(pageUrl: string, it: CatalogItem): Item {
  const item = addItem(pageUrl, it.title);
  const patch: Partial<Item> = {
    title: it.title,
    mediaUrl: it.mediaUrl,
    gone: false,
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
