import { DEFAULT_POLICY, type Policy } from '../../net/defaults';

export const JAPANESE_ASMR_POLICY: Partial<Policy> = {
  minIntervalMs: 3000,
  jitterMs: DEFAULT_POLICY.jitterMs,
  dailyBudget: 200,
  pageCacheTtlMs: DEFAULT_POLICY.pageCacheTtlMs,
};

export const JAPANESE_ASMR_LISTING_CACHE_TTL_MS = 30 * 60_000;
export const JAPANESE_ASMR_ITEM_CACHE_TTL_MS = 6 * 60 * 60_000;
