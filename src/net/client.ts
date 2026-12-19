// THE ONLY FILE ALLOWED TO CALL fetch(). Every request in the app goes through request() below.
// Pipeline (CLAUDE.md §2.2): dedupe → cache → connectivity → breaker → budget → item limit →
// limiter → re-check breaker → send → classify → record.

import {
  AppError,
  aborted,
  budgetExceeded,
  cellularDisabled,
  challenge,
  circuitOpen,
  forbidden,
  gone,
  httpError,
  itemLimit,
  networkError,
  offline,
} from '../errors';
import { Backoff, type BackoffDecision, parseRetryAfter } from './backoff';
import { Budget, nextLocalMidnight } from './budget';
import { PageCache } from './cache';
import {
  BUDGET_WARN_FRACTION,
  MAX_ATTEMPTS_PER_ITEM_LOAD,
  MAX_REQUESTS_PER_ITEM_LOAD,
  MAX_RESPONSE_BYTES,
  Policy,
  REQUEST_TIMEOUT_MS,
  RETRY_NETWORK_MS,
  WAKE_JITTER_MS,
} from './defaults';
import { Limiter } from './limiter';
import { NetLog } from './log';
import { KV } from './persist';
import { effectiveBudget, mergePolicy } from './policy';
import { linkedController, sleep } from './sleep';

export interface Connectivity {
  online: boolean;
  cellular: boolean;
}

export interface NetDeps {
  /** Defaults to the global fetch. Tests inject a mock. */
  fetch?: typeof fetch;
  kv: KV;
  connectivity: () => Promise<Connectivity>;
  allowCellular: () => boolean;
  /** User's daily budget setting (undefined = policy default). */
  userBudget: () => number | undefined;
  random?: () => number;
}

export type NetEvent =
  | { type: 'waiting'; host: string; until: number; session?: number }
  | { type: 'budgetWarning'; host: string; used: number; limit: number }
  | { type: 'changed' };

/** One "open this item" action. Counts its requests and can abort all of them at once. */
export class LoadSession {
  private static nextId = 1;
  readonly id = LoadSession.nextId++;
  readonly controller = new AbortController();
  firstAttempts = 0;
  attempts = 0;
  get signal(): AbortSignal {
    return this.controller.signal;
  }
  abort(): void {
    this.controller.abort();
  }
}

export interface GetOptions {
  headers?: Record<string, string>;
  /** Inclusive byte range. */
  range?: [number, number];
  session?: LoadSession;
  signal?: AbortSignal;
  /** Cache this text response (pages / JSON). */
  cache?: boolean;
  /** Skip a fresh cache entry (re-resolve of an expired signed URL). */
  bypassCache?: boolean;
  /**
   * Use a fresh saved copy only if it was saved at or after this time (ms); an older one is
   * loaded again. Page 2 of a list must not be older than the page 1 it continues (D56).
   */
  savedAfter?: number;
  /** Offline: answer with a saved (even expired) copy instead of OfflineError. Sends nothing. */
  staleIfOffline?: boolean;
  /** Return the body as bytes instead of text. */
  bytes?: boolean;
  policy?: Partial<Policy>;
}

export interface NetResponse {
  status: number;
  url: string;
  header(name: string): string | null;
  text?: string;
  bytes?: Uint8Array;
  fromCache: boolean;
  /** Served from an expired saved copy because the device is offline. */
  stale?: boolean;
  /** When the cached copy was downloaded (ms), for cached responses. */
  savedAt?: number;
  /** Sent a Range header but the server answered 200; the body was NOT downloaded. */
  rangeIgnored: boolean;
}

export interface NetClient {
  get(url: string, opts?: GetOptions): Promise<NetResponse>;
}

export function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase();
}

export function createNetClient(deps: NetDeps) {
  const random = deps.random ?? Math.random;
  const doFetch: typeof fetch = deps.fetch ?? ((input, init) => fetch(input, init));
  const backoff = new Backoff(deps.kv);
  const budget = new Budget(deps.kv);
  const cache = new PageCache(deps.kv);
  const limiter = new Limiter(random);
  const log = new NetLog();
  const inflight = new Map<string, Promise<NetResponse>>();
  const signalIds = new WeakMap<AbortSignal, number>();
  let nextSignalId = 1;

  function signalId(signal?: AbortSignal): number {
    if (!signal) return 0;
    const id = signalIds.get(signal) ?? nextSignalId++;
    signalIds.set(signal, id);
    return id;
  }
  const listeners = new Set<(e: NetEvent) => void>();
  let wakeUntil = 0;

  const ready = Promise.all([backoff.load(), budget.load(), cache.load()]).then(
    () => undefined,
  );

  const emit = (e: NetEvent) => listeners.forEach((l) => l(e));

  /** Check mutable limits under the host's slot, immediately before committing to a send. */
  async function beforeSend(host: string, policy: Policy, signal: AbortSignal, session?: LoadSession): Promise<number> {
    for (;;) {
      if (signal.aborted) throw aborted();
      const open = backoff.openUntil(host);
      if (open) throw circuitOpen(host, open);
      const conn = await deps.connectivity();
      if (signal.aborted) throw aborted();
      if (!conn.online) throw offline();
      if (conn.cellular && !deps.allowCellular()) throw cellularDisabled();
      const limit = effectiveBudget(policy, deps.userBudget());
      if (budget.used(host) >= limit) throw budgetExceeded(host, nextLocalMidnight());

      const until = Math.max(wakeUntil, backoff.retryUntil(host));
      if (until <= Date.now()) return limit;
      if (backoff.retryUntil(host) === until) emit({ type: 'waiting', host, until, session: session?.id });
      await sleep(until - Date.now(), signal);
    }
  }

  async function get(url: string, opts: GetOptions = {}): Promise<NetResponse> {
    await ready;
    const rangeStr = opts.range ? `bytes=${opts.range[0]}-${opts.range[1]}` : '';
    if (opts.session?.signal.aborted || opts.signal?.aborted) throw aborted();
    // Only callers with the same cancellation scope and response options can share a GET.
    const key = JSON.stringify([
      url, rangeStr, opts.session?.id, signalId(opts.signal),
      opts.bytes, opts.cache, opts.bypassCache, opts.savedAfter, opts.staleIfOffline,
      Object.entries(opts.headers ?? {}).sort(), mergePolicy(opts.policy),
    ]);
    const existing = inflight.get(key);
    if (existing) return existing;
    const p = doGet(url, rangeStr, opts).finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  async function doGet(url: string, rangeStr: string, opts: GetOptions): Promise<NetResponse> {
    const host = hostOf(url);
    const policy = mergePolicy(opts.policy);
    const session = opts.session;
    const signal = linkedController(session?.signal, opts.signal).signal;
    const path = new URL(url).pathname;

    // Cache
    if (opts.cache && !opts.bypassCache) {
      const c = cache.fresh(url);
      if (c && (opts.savedAfter == null || (c.savedAt ?? 0) >= opts.savedAfter)) return cachedResponse(c);
    }

    // Item first-attempt limit
    if (session) {
      if (session.firstAttempts >= MAX_REQUESTS_PER_ITEM_LOAD) throw itemLimit();
      session.firstAttempts += 1;
    }

    let attempt = 0;
    let networkRetried = false;

    for (;;) {
      if (signal.aborted) throw aborted();
      attempt += 1;

      // Connectivity
      const conn = await deps.connectivity();
      if (!conn.online) {
        const saved = opts.cache && opts.staleIfOffline ? cache.peek(url) : undefined;
        if (saved) return { ...cachedResponse(saved), stale: true };
        throw offline();
      }
      if (conn.cellular && !deps.allowCellular()) throw cellularDisabled();

      // Breaker
      const open = backoff.openUntil(host);
      if (open) {
        log.add({ at: Date.now(), host, method: 'GET', path, range: rangeStr, status: 'blocked', ms: 0, attempt, session: session?.id });
        throw circuitOpen(host, open);
      }

      // Budget
      const limit = effectiveBudget(policy, deps.userBudget());
      const used = budget.used(host);
      if (used >= limit) throw budgetExceeded(host, nextLocalMidnight());

      // Wake jitter (after foreground / network regained)
      if (wakeUntil > Date.now()) await sleep(wakeUntil - Date.now(), signal);

      const started = Date.now();
      let res: Response;
      let rangeIgnored = false;
      let tooLarge = false;
      let retry: BackoffDecision | undefined;
      let body: { text?: string; bytes?: Uint8Array } = {};
      const reqController = linkedController(signal);
      try {
        res = await limiter.run(host, policy.minIntervalMs, policy.jitterMs, signal, async () => {
          const currentLimit = await beforeSend(host, policy, signal, session);
          if (signal.aborted) throw aborted();
          if (session) {
            if (session.attempts >= MAX_ATTEMPTS_PER_ITEM_LOAD) throw itemLimit();
            session.attempts += 1;
          }
          const count = budget.increment(host);
          if (count >= currentLimit * BUDGET_WARN_FRACTION) emit({ type: 'budgetWarning', host, used: count, limit: currentLimit });

          const headers: Record<string, string> = { ...(opts.headers ?? {}) };
          if (rangeStr) headers.Range = rangeStr;
          const stale = opts.cache ? cache.peek(url) : undefined;
          if (stale?.etag) headers['If-None-Match'] = stale.etag;
          if (stale?.lastModified) headers['If-Modified-Since'] = stale.lastModified;

          const timeout = setTimeout(() => reqController.abort(), REQUEST_TIMEOUT_MS);
          try {
            const r = await doFetch(url, { method: 'GET', headers, signal: reqController.signal });
            if (rangeStr && r.status === 200) {
              // Server ignored Range: never download a whole MP3. Drop the body now.
              rangeIgnored = true;
              reqController.abort();
            } else if ((r.status === 200 || r.status === 206) && Number(r.headers.get('content-length')) > MAX_RESPONSE_BYTES) {
              // Announces a body far bigger than anything this app reads: don't download it.
              tooLarge = true;
              reqController.abort();
            } else if (r.status === 200 || r.status === 206) {
              body = opts.bytes
                ? { bytes: new Uint8Array(await r.arrayBuffer()) }
                : { text: await r.text() };
            }
            const mitigated = r.headers.get('cf-mitigated')?.toLowerCase() === 'challenge';
            if (!mitigated && !tooLarge) {
              // Apply host-wide cooldowns before the next request can acquire the slot.
              if (r.status === 429 || [500, 502, 503, 504].includes(r.status)) {
                const after = parseRetryAfter(r.headers.get('retry-after'));
                retry = r.status === 429 ? backoff.on429(host, after) : backoff.on5xx(host, after);
              } else if ([200, 206, 304].includes(r.status)) {
                backoff.onSuccess(host);
              }
            }
            return r;
          } finally {
            clearTimeout(timeout);
          }
        });
      } catch (e) {
        // Our own errors (breaker opened while queued, caller abort) pass straight through.
        if (e instanceof AppError) throw e;
        if (signal.aborted) {
          log.add({ at: started, host, method: 'GET', path, range: rangeStr, status: 'aborted', ms: Date.now() - started, attempt, session: session?.id });
          throw aborted();
        }
        log.add({ at: started, host, method: 'GET', path, range: rangeStr, status: 'error', ms: Date.now() - started, attempt, session: session?.id });
        const now = await deps.connectivity();
        if (!networkRetried && now.online) {
          networkRetried = true;
          await sleep(RETRY_NETWORK_MS, signal);
          continue;
        }
        throw networkError(host);
      }

      const status = res.status;
      log.add({ at: started, host, method: 'GET', path, range: rangeStr, status, ms: Date.now() - started, attempt, session: session?.id });
      const header = (n: string) => res.headers.get(n);
      // No retry, no breaker: the server is fine, the link just isn't something to download.
      if (tooLarge) throw httpError(host, 413);

      // Cloudflare challenge (rule 9): a stop, never a retry, and not a sign of overload,
      // so no backoff counters move. The user may complete it in the in-app browser.
      if ((header('cf-mitigated') ?? '').toLowerCase() === 'challenge') throw challenge(host, url);

      if (status === 200 || status === 206) {
        if (opts.cache && body.text != null) {
          cache.put({
            url,
            status,
            contentType: header('content-type'),
            text: body.text,
            etag: header('etag'),
            lastModified: header('last-modified'),
            freshUntil: Date.now() + policy.pageCacheTtlMs,
          });
        }
        emit({ type: 'changed' });
        return { status, url, header, ...body, fromCache: false, rangeIgnored };
      }

      if (status === 304) {
        const c = cache.peek(url);
        if (c) {
          cache.refresh(url, Date.now() + policy.pageCacheTtlMs);
          return cachedResponse(c);
        }
        throw httpError(host, status);
      }

      if (status === 401 || status === 403) throw forbidden(host, status);
      if (status === 404 || status === 410) {
        cache.delete(url);
        throw gone(host, status);
      }

      if (retry) {
        emit({ type: 'changed' });
        if (retry.action === 'open') throw circuitOpen(host, retry.until);
        const until = backoff.retryUntil(host);
        emit({ type: 'waiting', host, until, session: session?.id });
        await sleep(until - Date.now(), signal);
        continue;
      }

      throw httpError(host, status);
    }
  }

  function cachedResponse(c: { url: string; status: number; text: string; contentType: string | null; savedAt?: number }): NetResponse {
    return {
      ...(c.savedAt ? { savedAt: c.savedAt } : {}),
      status: c.status,
      url: c.url,
      header: (n) => (n.toLowerCase() === 'content-type' ? c.contentType : null),
      text: c.text,
      fromCache: true,
      rangeIgnored: false,
    };
  }

  /**
   * A request this client cannot send itself but must still govern: the in-app browser's
   * top-frame navigation when the user opens a Cloudflare check. Same connectivity, breaker,
   * budget, limiter and log as get(). `run` performs the navigation and resolves once it has
   * finished loading (or failed); it is never called if any guard rejects.
   */
  async function external(url: string, opts: { policy?: Partial<Policy>; signal?: AbortSignal }, run: () => Promise<void>): Promise<void> {
    await ready;
    const host = hostOf(url);
    const policy = mergePolicy(opts.policy);
    const signal = linkedController(opts.signal).signal;
    const path = new URL(url).pathname;
    const conn = await deps.connectivity();
    if (!conn.online) throw offline();
    if (conn.cellular && !deps.allowCellular()) throw cellularDisabled();
    const open = backoff.openUntil(host);
    if (open) {
      log.add({ at: Date.now(), host, method: 'NAV', path, status: 'blocked', ms: 0, attempt: 1 });
      throw circuitOpen(host, open);
    }
    const limit = effectiveBudget(policy, deps.userBudget());
    if (budget.used(host) >= limit) throw budgetExceeded(host, nextLocalMidnight());
    if (wakeUntil > Date.now()) await sleep(wakeUntil - Date.now(), signal);
    const started = Date.now();
    await limiter.run(host, policy.minIntervalMs, policy.jitterMs, signal, async () => {
      const currentLimit = await beforeSend(host, policy, signal);
      if (signal.aborted) throw aborted();
      const count = budget.increment(host);
      if (count >= currentLimit * BUDGET_WARN_FRACTION) emit({ type: 'budgetWarning', host, used: count, limit: currentLimit });
      try {
        await run();
        log.add({ at: started, host, method: 'NAV', path, status: 'nav', ms: Date.now() - started, attempt: 1 });
      } catch (e) {
        log.add({ at: started, host, method: 'NAV', path, status: 'error', ms: Date.now() - started, attempt: 1 });
        throw e;
      }
    });
    emit({ type: 'changed' });
  }

  return {
    ready,
    get,
    external,
    log,
    backoff,
    budget,
    /**
     * The saved copy of a page, if there is one (fresh or expired). Only reads what is already on
     * the phone: never sends a request, never counts against anything, doesn't change the cache.
     */
    savedPage(url: string): { text: string; savedAt?: number } | undefined {
      const e = cache.peek(url);
      return e && e.status === 200 ? { text: e.text, ...(e.savedAt != null ? { savedAt: e.savedAt } : {}) } : undefined;
    },
    /** Drop one saved page (e.g. it could not be parsed), so the next open fetches it again. */
    forget(url: string) {
      cache.delete(url);
    },
    /** Drop every saved page. Costs no request. */
    clearCache() {
      cache.clear();
    },
    /** Call when the app comes to the foreground or the network returns. */
    noteWake() {
      const [lo, hi] = WAKE_JITTER_MS;
      wakeUntil = Date.now() + lo + Math.floor(random() * (hi - lo));
    },
    resetBreakers() {
      backoff.resetAll();
      this.noteWake();
      emit({ type: 'changed' });
    },
    subscribe(l: (e: NetEvent) => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

export type Net = ReturnType<typeof createNetClient>;
