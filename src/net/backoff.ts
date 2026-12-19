import {
  BACKOFF_429_MS,
  BREAKER_OPEN_MS,
  MAX_RETRY_AFTER_WAIT_MS,
  RETRY_5XX_MS,
} from './defaults';
import { KV, Persisted } from './persist';

interface HostState {
  openUntil: number;
  retryUntil?: number;
  c429: number;
  c5xx: number;
}

export type BackoffDecision = { action: 'wait'; ms: number } | { action: 'open'; until: number };

/** Parse Retry-After (delta seconds or HTTP-date) into milliseconds from now. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const v = value.trim();
  if (/^\d+$/.test(v)) return parseInt(v, 10) * 1000;
  const t = Date.parse(v);
  if (Number.isNaN(t)) return null;
  return Math.max(0, t - now);
}

/** Per-host 429 / 5xx counters and the circuit breaker. Persisted. */
export class Backoff {
  private store: Persisted<Record<string, HostState>>;
  constructor(kv: KV) {
    this.store = new Persisted<Record<string, HostState>>(kv, 'onsei:net:breaker', {});
  }
  load = () => this.store.load();

  private get(host: string): HostState {
    return (this.store.value[host] ??= { openUntil: 0, c429: 0, c5xx: 0 });
  }

  openUntil(host: string): number {
    const s = this.store.value[host];
    return s && s.openUntil > Date.now() ? s.openUntil : 0;
  }

  retryUntil(host: string): number {
    return this.store.value[host]?.retryUntil ?? 0;
  }

  /** All hosts with an open breaker, for the UI. */
  openHosts(): { host: string; until: number }[] {
    const now = Date.now();
    return Object.entries(this.store.value)
      .filter(([, s]) => s.openUntil > now)
      .map(([host, s]) => ({ host, until: s.openUntil }));
  }

  onSuccess(host: string): void {
    const s = this.store.value[host];
    if (s && (s.c429 || s.c5xx || s.retryUntil)) {
      s.c429 = 0;
      s.c5xx = 0;
      delete s.retryUntil;
      this.store.save();
    }
  }

  private open(host: string, ms: number): BackoffDecision {
    const s = this.get(host);
    s.openUntil = Date.now() + ms;
    delete s.retryUntil;
    s.c429 = 0;
    s.c5xx = 0;
    this.store.save();
    return { action: 'open', until: s.openUntil };
  }

  private wait(s: HostState, ms: number): BackoffDecision {
    s.retryUntil = Date.now() + ms;
    this.store.save();
    return { action: 'wait', ms };
  }

  on429(host: string, retryAfterMs: number | null): BackoffDecision {
    const s = this.get(host);
    s.c429 += 1;
    if (retryAfterMs != null && retryAfterMs > MAX_RETRY_AFTER_WAIT_MS) {
      return this.open(host, Math.max(BREAKER_OPEN_MS, retryAfterMs));
    }
    if (s.c429 > BACKOFF_429_MS.length) return this.open(host, BREAKER_OPEN_MS);
    return this.wait(s, retryAfterMs ?? BACKOFF_429_MS[s.c429 - 1]);
  }

  on5xx(host: string, retryAfterMs: number | null): BackoffDecision {
    const s = this.get(host);
    s.c5xx += 1;
    if (retryAfterMs != null && retryAfterMs > MAX_RETRY_AFTER_WAIT_MS) {
      return this.open(host, Math.max(BREAKER_OPEN_MS, retryAfterMs));
    }
    if (s.c5xx >= 2) return this.open(host, BREAKER_OPEN_MS);
    return this.wait(s, retryAfterMs ?? RETRY_5XX_MS);
  }

  /** Settings → "Reset circuit breakers". Does not touch the daily budget. */
  resetAll(): void {
    this.store.value = {};
    this.store.save();
  }
}
