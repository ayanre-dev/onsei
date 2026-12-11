// Every rate-limit number lives here. Adapters can only make these stricter (see policy.ts).

export interface Policy {
  minIntervalMs: number;
  jitterMs: number;
  maxConcurrent: 1;
  dailyBudget: number;
  pageCacheTtlMs: number;
}

export const DEFAULT_POLICY: Policy = {
  minIntervalMs: 2000,
  jitterMs: 500,
  maxConcurrent: 1,
  dailyBudget: 200,
  pageCacheTtlMs: 6 * 3600_000,
};

export const REQUEST_TIMEOUT_MS = 15_000;
export const MAX_REQUESTS_PER_ITEM_LOAD = 4;
export const MAX_ATTEMPTS_PER_ITEM_LOAD = 7;
export const BREAKER_OPEN_MS = 15 * 60_000;
export const BACKOFF_429_MS = [30_000, 60_000, 120_000];
export const RETRY_5XX_MS = 5_000;
export const RETRY_NETWORK_MS = 3_000;
export const MAX_RETRY_AFTER_WAIT_MS = 5 * 60_000;
export const WAKE_JITTER_MS: [number, number] = [1000, 3000];
export const MAX_ID3_TAG_BYTES = 4 * 1024 * 1024;
export const BUDGET_WARN_FRACTION = 0.8;
export const MIN_USER_BUDGET = 20;
/** LRU. Site pages are compacted (~13 K listing, ~35 K item), so this is ~250-400 pages for offline reading (D45). */
export const PAGE_CACHE_MAX_ENTRIES = 400;
/** Total cached text, in characters. Older entries are evicted first. */
export const PAGE_CACHE_MAX_CHARS = 8_000_000;
export const SEEK_MIN_INTERVAL_MS = 1000;
export const LOG_SIZE = 200;

/**
 * A response that announces a body bigger than this is refused before it is read (D62): a
 * playlist is a few KB and a site page well under 1 MB; a wrong or hostile link must not make the
 * app download a whole file into memory.
 */
export const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
