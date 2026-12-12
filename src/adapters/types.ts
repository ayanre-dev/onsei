import type { NetClient, LoadSession } from '../net/client';
import type { Policy } from '../net/defaults';
import type { Chapter } from '../types';

export type AdapterPolicy = Policy;

export interface ResolvedItem {
  title: string;
  mediaUrl: string;
  chapters?: Chapter[];
  expiresAt?: number;
}

export interface ResolveContext {
  net: NetClient;
  session: LoadSession;
  /** Site pages must be resolved by the WebView-backed client, never native fetch. */
  transport: 'native' | 'webview';
  /** True when re-resolving an expired signed URL: skip the page cache. */
  bypassCache: boolean;
}

export interface CatalogMenuEntry {
  label: string;
  url: string;
}

export interface CatalogListingItem {
  title: string;
  url: string;
  thumb?: string;
}

export interface CatalogListing {
  items: CatalogListingItem[];
  nextPage?: string;
  /** The sort options this page offers (its own sort bar, or the home page's menu). */
  sorts?: SortOption[];
}

/** How a list can be ordered, as the site offers it. */
export type SortKey = 'recent' | 'popular' | 'comments' | 'random' | 'oldest' | 'title';
/** The time window of a ranking ('all' = no window). */
export type SortPeriod = 'recent' | 'week' | '2_weeks' | 'month' | '6_months' | 'year' | 'all';

export interface SortOption {
  key: SortKey;
  /** Periods offered for a ranking, in display order; empty for the others. */
  periods: SortPeriod[];
}

export interface SortChoice {
  key: SortKey;
  period?: SortPeriod;
}

export interface CatalogComment {
  id: string;
  author: string;
  /** ISO date-time, when the page gives one. */
  date?: string;
  text: string;
  /** 1 = top level, 2+ = reply depth. */
  depth: number;
}

export interface CatalogComments {
  /** In page order (newest page first on the site; replies follow their parent). */
  items: CatalogComment[];
  /** The next older comment page, if any. Loaded only when the person asks. */
  olderUrl?: string;
}

/** One piece of an item's description, in page order. */
export type DescriptionBlock =
  | { kind: 'text'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'image'; url: string };

/** A label and the site listing it opens (circle, voice actor, tag). */
export interface CatalogLink {
  label: string;
  url: string;
}

export interface CatalogItem extends ResolvedItem {
  thumb?: string;
  /** Cover plus the work's other images, in gallery order (the cover first). */
  gallery?: string[];
  /** DLsite product code, e.g. RJ01234567. */
  rj?: string;
  /** Circle (the maker). */
  circle?: string;
  /** The circle's listing on the site, when the page links it. */
  circleUrl?: string;
  /** Voice actors, as the page lists them. */
  cv?: string;
  /** Each voice actor with their listing (a tag page), when the page links it. */
  cvLinks?: CatalogLink[];
  /** The work's tags, each with its listing. */
  tags?: CatalogLink[];
  /** The work's description from its page (text, headings, images). */
  description?: DescriptionBlock[];
  /** The comment page shown on the item page itself (no extra request). */
  comments?: CatalogComments;
  /** The site's own "More Like This" works on the item page (no extra request). */
  related?: CatalogListingItem[];
}

export interface SiteCatalog {
  homeUrl: string;
  searchUrl(query: string): string;
  /** Tag slug from a tag listing URL (undefined if the URL isn't a single tag). */
  tagSlug?(url: string): string | undefined;
  /** Works having ALL these tags, optionally also matching a search query. */
  tagsUrl?(slugs: string[], query?: string): string;
  allowedHosts: readonly string[];
  listingCacheTtlMs: number;
  itemCacheTtlMs: number;
  parseMenu(html: string): CatalogMenuEntry[];
  parseListing(html: string, pageUrl: string): CatalogListing;
  parseItem(html: string, pageUrl: string): CatalogItem;
  parseComments(html: string, pageUrl: string): CatalogComments;
  /** The same list in another order; every search word and tag is kept (the app builds the address). */
  sortUrl?(url: string, choice: SortChoice): string;
  /** The order a list address asks for. */
  sortOf?(url: string): SortChoice;
  /** Page n of the same list (same search, tags and order). */
  pageUrl?(url: string, n: number): string;
  /** The page number a list address shows (1 when it has none). */
  pageOf?(url: string): number;
  /** Shrink a page to what the parsers read, for the cache; null = keep the page as is. */
  compactPage?(html: string): string | null;
}

export interface SiteAdapter {
  id: string;
  matches(url: string): boolean;
  /** Merged with defaults; can only be stricter. */
  policy: Partial<Policy>;
  /** At most one page request (+ one optional JSON request), always through ctx.net. */
  resolve(url: string, ctx: ResolveContext): Promise<ResolvedItem>;
  headers?(): Record<string, string>;
  catalog?: SiteCatalog;
  /** Hosts allowed to receive this adapter's Cookie header. */
  cookieHosts?: string[];
  needsWebLogin?: boolean;
}
