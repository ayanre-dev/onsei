import { DEFAULT_POLICY, MIN_USER_BUDGET, Policy } from './defaults';

/** Merge an adapter's policy with the defaults. The result is never looser than the defaults. */
export function mergePolicy(p: Partial<Policy> = {}): Policy {
  return {
    minIntervalMs: Math.max(DEFAULT_POLICY.minIntervalMs, p.minIntervalMs ?? 0),
    jitterMs: Math.max(DEFAULT_POLICY.jitterMs, p.jitterMs ?? 0),
    maxConcurrent: 1,
    dailyBudget: Math.min(DEFAULT_POLICY.dailyBudget, p.dailyBudget ?? Infinity),
    pageCacheTtlMs: Math.max(DEFAULT_POLICY.pageCacheTtlMs, p.pageCacheTtlMs ?? 0),
  };
}

/** The user can lower the daily budget, never below MIN_USER_BUDGET and never above the policy. */
export function effectiveBudget(policy: Policy, userLimit?: number): number {
  if (userLimit == null || !Number.isFinite(userLimit)) return policy.dailyBudget;
  return Math.min(policy.dailyBudget, Math.max(MIN_USER_BUDGET, Math.floor(userLimit)));
}
