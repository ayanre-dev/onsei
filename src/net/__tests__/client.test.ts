import { createNetClient, LoadSession, NetDeps } from '../client';
import { memoryKV, KV, prefixedKV } from '../persist';
import { mergePolicy, effectiveBudget } from '../policy';
import { DEFAULT_POLICY, MAX_RESPONSE_BYTES, PAGE_CACHE_MAX_CHARS } from '../defaults';
import { probe, probeFile } from '../probe';

type Reply = { status: number; headers?: Record<string, string>; body?: string };

/** Mock fetch that answers from a script and records when each call happened. */
function scripted(replies: (Reply | 'neterr')[]) {
  const calls: { url: string; at: number; headers: Record<string, string> }[] = [];
  const fn = jest.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, at: Date.now(), headers: init.headers as Record<string, string> });
    const r = replies.length > 1 ? replies.shift()! : replies[0];
    if (r === 'neterr') throw new TypeError('Network request failed');
    const h = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    return {
      status: r.status,
      headers: { get: (n: string) => h[n.toLowerCase()] ?? null },
      text: async () => r.body ?? '',
      arrayBuffer: async () => new TextEncoder().encode(r.body ?? '').buffer,
    } as unknown as Response;
  });
  return { fn, calls };
}

function client(replies: (Reply | 'neterr')[], over: Partial<NetDeps> = {}, kv: KV = memoryKV()) {
  const f = scripted(replies);
  let online = true;
  const net = createNetClient({
    fetch: f.fn as unknown as typeof fetch,
    kv,
    connectivity: async () => ({ online, cellular: false }),
    allowCellular: () => false,
    userBudget: () => undefined,
    random: () => 0,
    ...over,
  });
  return { net, ...f, setOnline: (v: boolean) => (online = v), kv };
}

const A = 'https://a.example/page';
const A2 = 'https://a.example/other';
const B = 'https://b.example/page';
const ok: Reply = { status: 200, body: 'ok' };

/** Run a promise to completion while advancing fake time. */
async function settle<T>(p: Promise<T>, ms = 60 * 60_000): Promise<{ value?: T; error?: any }> {
  let out: { value?: T; error?: any } | undefined;
  p.then((value) => (out = { value }), (error) => (out = { error }));
  for (let t = 0; t < ms && !out; t += 250) await jest.advanceTimersByTimeAsync(250);
  if (!out) throw new Error('did not settle');
  return out;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-08T10:00:00'));
});
afterEach(() => jest.useRealTimers());

describe('limiter', () => {
  it('spaces requests to the same host by >= 2 s and never overlaps them', async () => {
    const { net, calls } = client([ok]);
    const all = Promise.all([net.get(A), net.get(A2), net.get(`${A}?3`)]);
    await settle(all);
    expect(calls).toHaveLength(3);
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(2000);
    expect(calls[2].at - calls[1].at).toBeGreaterThanOrEqual(2000);
  });

  it('adds jitter within 0..500 ms', async () => {
    const { net, calls } = client([ok], { random: () => 0.999 });
    await settle(Promise.all([net.get(A), net.get(A2)]));
    const gap = calls[1].at - calls[0].at;
    expect(gap).toBeGreaterThanOrEqual(2000);
    expect(gap).toBeLessThanOrEqual(2500);
  });

  it('different hosts do not wait for each other', async () => {
    const { net, calls } = client([ok]);
    await settle(Promise.all([net.get(A), net.get(B)]));
    expect(Math.abs(calls[1].at - calls[0].at)).toBeLessThan(2000);
  });

  it('dedupes identical in-flight GETs', async () => {
    const { net, fn } = client([ok]);
    await settle(Promise.all([1, 2, 3, 4, 5].map(() => net.get(A))));
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('cancellation', () => {
  it('restarts the same URL after the original caller cancels it', async () => {
    const controller = new AbortController();
    const { net, fn } = client([ok]);
    const first = net.get(A, { signal: controller.signal });
    const original = settle(first);
    controller.abort();
    const next = await settle(net.get(A));
    expect((await original).error.kind).toBe('aborted');
    expect(next.value?.text).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('cancels a queued navigation while a request is still running', async () => {
    const { net, fn } = client([ok]);
    let unblock!: () => void;
    const active = net.external(A, {}, () => new Promise<void>((resolve) => { unblock = resolve; }));
    await jest.advanceTimersByTimeAsync(10);
    const ctrl = new AbortController();
    const cancelled = net.external(A, { signal: ctrl.signal }, jest.fn());
    const outgoing = net.get(A2);
    const pending = settle(cancelled, 2000);
    ctrl.abort();
    expect((await pending).error.kind).toBe('aborted');
    expect(fn).not.toHaveBeenCalled();
    unblock();
    await active;
    expect((await settle(outgoing)).value?.text).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('cache', () => {
  it('fresh entry → no request; stale → conditional request; 304 → cached body', async () => {
    const { net, fn, calls } = client([
      { status: 200, body: 'page', headers: { etag: '"v1"' } },
      { status: 304 },
    ]);
    await settle(net.get(A, { cache: true }));
    const again = await settle(net.get(A, { cache: true }));
    expect(again.value!.fromCache).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);

    jest.setSystemTime(Date.now() + DEFAULT_POLICY.pageCacheTtlMs + 1);
    const revalidated = await settle(net.get(A, { cache: true }));
    expect(fn).toHaveBeenCalledTimes(2);
    expect(calls[1].headers['If-None-Match']).toBe('"v1"');
    expect(revalidated.value!.text).toBe('page');
  });
});

describe('429 / 5xx / errors', () => {
  it('applies Retry-After to a different request already queued for the same host', async () => {
    const { net, calls } = client([{ status: 429, headers: { 'Retry-After': '10' } }, ok]);
    await settle(Promise.all([net.get(A), net.get(A2)]));
    expect(calls).toHaveLength(3);
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(10_000);
  });

  it('keeps Retry-After across cancellation and a client restart', async () => {
    const kv = memoryKV();
    const first = client([{ status: 429, headers: { 'Retry-After': '10' } }], {}, kv);
    const controller = new AbortController();
    const request = first.net.get(A, { signal: controller.signal });
    const result = settle(request);
    await jest.advanceTimersByTimeAsync(100);
    controller.abort();
    expect((await result).error.kind).toBe('aborted');

    const second = client([ok], {}, kv);
    await settle(second.net.get(A2));
    expect(second.calls[0].at - first.calls[0].at).toBeGreaterThanOrEqual(10_000);
  });

  it('honours Retry-After exactly', async () => {
    const { net, calls } = client([{ status: 429, headers: { 'Retry-After': '10' } }, ok]);
    await settle(net.get(A));
    expect(calls).toHaveLength(2);
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(10_000);
    expect(calls[1].at - calls[0].at).toBeLessThan(12_000);
  });

  it('429 without Retry-After: 30/60/120 s, then breaker; later calls send nothing', async () => {
    const { net, calls, fn } = client([{ status: 429 }]);
    const r = await settle(net.get(A));
    expect(r.error.kind).toBe('circuit');
    expect(calls).toHaveLength(4);
    const gaps = calls.slice(1).map((c, i) => c.at - calls[i].at);
    expect(gaps[0]).toBeGreaterThanOrEqual(30_000);
    expect(gaps[1]).toBeGreaterThanOrEqual(60_000);
    expect(gaps[2]).toBeGreaterThanOrEqual(120_000);

    // The user mashing retry sends nothing.
    for (let i = 0; i < 5; i++) expect((await settle(net.get(A))).error.kind).toBe('circuit');
    expect(fn).toHaveBeenCalledTimes(4);

    // After 15 minutes the breaker closes.
    jest.setSystemTime(Date.now() + 15 * 60_000 + 1);
    expect((await settle(net.get(A2))).error.kind).toBe('circuit'); // still 429 → counts again
  });

  it('long Retry-After opens the breaker instead of waiting', async () => {
    const { net, fn } = client([{ status: 429, headers: { 'Retry-After': '3600' } }]);
    const r = await settle(net.get(A));
    expect(r.error.kind).toBe('circuit');
    expect(r.error.info.until - Date.now()).toBeGreaterThan(59 * 60_000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('503: one retry after 5 s, second failure opens breaker', async () => {
    const { net, calls } = client([{ status: 503 }]);
    const r = await settle(net.get(A));
    expect(r.error.kind).toBe('circuit');
    expect(calls).toHaveLength(2);
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(5000);
  });

  it('503 then 200 resets the counter', async () => {
    const { net, fn } = client([{ status: 503 }, ok, { status: 503 }, ok]);
    await settle(net.get(A));
    const r = await settle(net.get(A2));
    expect(r.value!.status).toBe(200);
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it.each([
    [401, 'forbidden'],
    [403, 'forbidden'],
    [404, 'gone'],
    [410, 'gone'],
    [418, 'http'],
  ])('%i → %s with exactly one request', async (status, kind) => {
    const { net, fn } = client([{ status }]);
    expect((await settle(net.get(A))).error.kind).toBe(kind);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('network error: one retry after 3 s when online', async () => {
    const { net, calls } = client(['neterr']);
    const r = await settle(net.get(A));
    expect(r.error.kind).toBe('network');
    expect(calls).toHaveLength(2);
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(3000);
  });

  it('offline: no request at all', async () => {
    const c = client([ok]);
    c.setOnline(false);
    expect((await settle(c.net.get(A))).error.kind).toBe('offline');
    expect(c.fn).not.toHaveBeenCalled();
  });

  it('offline with staleIfOffline: serves the saved (expired) copy, sends nothing', async () => {
    const c = client([{ status: 200, body: 'saved page' }]);
    await settle(c.net.get(A, { cache: true }));
    const savedAt = Date.now();
    jest.setSystemTime(Date.now() + 3 * 24 * 3600_000); // long expired
    c.setOnline(false);
    const r = await settle(c.net.get(A, { cache: true, staleIfOffline: true }));
    expect(r.value).toMatchObject({ text: 'saved page', fromCache: true, stale: true });
    expect(r.value!.savedAt).toBeLessThanOrEqual(savedAt);
    expect(c.fn).toHaveBeenCalledTimes(1);
    // Without the option, or with nothing saved, offline is still an error.
    expect((await settle(c.net.get(A, { cache: true }))).error.kind).toBe('offline');
    expect((await settle(c.net.get(A2, { cache: true, staleIfOffline: true }))).error.kind).toBe('offline');
    expect(c.fn).toHaveBeenCalledTimes(1);
  });

  it('cellular with streaming on cellular off: no request', async () => {
    const c = client([ok], { connectivity: async () => ({ online: true, cellular: true }) });
    expect((await settle(c.net.get(A))).error.kind).toBe('cellular');
    expect(c.fn).not.toHaveBeenCalled();
  });
});

describe('budget', () => {
  it('shares the last slot between queued requests and browser navigation', async () => {
    const { net, fn } = client([ok], { userBudget: () => 20 });
    await net.ready;
    for (let i = 0; i < 19; i++) net.budget.increment('a.example');
    const navigate = jest.fn(async () => {});
    const result = await settle(
      Promise.allSettled([net.get(A), net.get(A2), net.external(A, {}, navigate)]),
    );
    expect(result.value?.map((entry) => entry.status === 'rejected' ? entry.reason.kind : 'sent').sort()).toEqual(['budget', 'budget', 'sent']);
    expect(net.budget.used('a.example')).toBe(20);
    expect(fn.mock.calls.length + navigate.mock.calls.length).toBe(1);
  });

  it('stops at the daily limit, counts retries, resets next day', async () => {
    const { net, fn } = client([ok], { userBudget: () => 20 });
    for (let i = 0; i < 20; i++) await settle(net.get(`${A}?${i}`));
    expect(fn).toHaveBeenCalledTimes(20);
    const r = await settle(net.get(`${A}?x`));
    expect(r.error.kind).toBe('budget');
    expect(fn).toHaveBeenCalledTimes(20);

    jest.setSystemTime(new Date('2026-12-09T00:00:01'));
    expect((await settle(net.get(`${A}?y`))).value!.status).toBe(200);
  });

  it('retries count against the budget', async () => {
    const { net } = client([{ status: 429, headers: { 'Retry-After': '1' } }, ok]);
    await settle(net.get(A));
    expect(net.budget.used('a.example')).toBe(2);
  });

  it('user cannot raise the budget above the policy or below 20', () => {
    expect(effectiveBudget(DEFAULT_POLICY, 5000)).toBe(200);
    expect(effectiveBudget(DEFAULT_POLICY, 1)).toBe(20);
  });
});

describe('item load session', () => {
  it('rejects the 5th first attempt', async () => {
    const { net, fn } = client([ok]);
    const s = new LoadSession();
    for (let i = 0; i < 4; i++) await settle(net.get(`${A}?${i}`, { session: s }));
    expect((await settle(net.get(`${A}?5`, { session: s }))).error.kind).toBe('itemLimit');
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it('caps total attempts including retries at 7', async () => {
    const { net, fn } = client([{ status: 429, headers: { 'Retry-After': '1' } }, { status: 429, headers: { 'Retry-After': '1' } }, { status: 429, headers: { 'Retry-After': '1' } }, ok]);
    const s = new LoadSession();
    await settle(net.get(A, { session: s })); // 4 attempts
    await settle(net.get(A2, { session: s })); // 5
    await settle(net.get(`${A}?3`, { session: s })); // 6
    await settle(net.get(`${A}?4`, { session: s })); // 7
    expect(s.attempts).toBe(7);
    expect(fn).toHaveBeenCalledTimes(7);
  });

  it('aborting a session drops queued requests without sending them', async () => {
    const { net, fn } = client([ok]);
    const s = new LoadSession();
    const first = net.get(A, { session: s });
    const second = net.get(A2, { session: s });
    await jest.advanceTimersByTimeAsync(100);
    s.abort();
    await settle(first);
    expect((await settle(second)).error.kind).toBe('aborted');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('persistence', () => {
  it('breaker and budget survive an app restart', async () => {
    const kv = memoryKV();
    const first = client([{ status: 429, headers: { 'Retry-After': '3600' } }], {}, kv);
    await settle(first.net.get(A));
    await jest.advanceTimersByTimeAsync(10);

    const second = client([ok], {}, kv);
    expect((await settle(second.net.get(A))).error.kind).toBe('circuit');
    expect(second.fn).not.toHaveBeenCalled();
    expect(second.net.budget.used('a.example')).toBe(1);
  });

  it('reset breakers clears the block but not the budget', async () => {
    const { net } = client([{ status: 429, headers: { 'Retry-After': '3600' } }, ok]);
    await settle(net.get(A));
    net.resetBreakers();
    expect((await settle(net.get(A2))).value!.status).toBe(200);
    expect(net.budget.used('a.example')).toBe(2);
  });
});

describe('probe', () => {
  it('reads status, length and the 10 ID3 header bytes in one request', async () => {
    const { net, fn, calls } = client([
      { status: 206, headers: { 'Content-Type': 'audio/mpeg', 'Content-Range': 'bytes 0-9/123456' }, body: 'ID3abcdefg' },
    ]);
    const r = (await settle(probeFile(net, 'https://cdn.example/a.mp3'))).value!;
    expect(fn).toHaveBeenCalledTimes(1);
    expect(calls[0].headers.Range).toBe('bytes=0-9');
    expect(r.totalLength).toBe(123456);
    expect(r.head).toHaveLength(10);
  });

  it('server ignoring Range → body never read', async () => {
    const f = scripted([{ status: 200, headers: { 'Content-Type': 'audio/mpeg' }, body: 'x'.repeat(1000) }]);
    const read = jest.fn();
    const net = createNetClient({
      fetch: (async (u: string, i: RequestInit) => {
        const r = await f.fn(u, i);
        return { ...r, status: r.status, headers: r.headers, arrayBuffer: read, text: read } as unknown as Response;
      }) as unknown as typeof fetch,
      kv: memoryKV(),
      connectivity: async () => ({ online: true, cellular: false }),
      allowCellular: () => false,
      userBudget: () => undefined,
    });
    const r = (await settle(probeFile(net, 'https://cdn.example/a.mp3'))).value!;
    expect(r.rangeSupported).toBe(false);
    expect(read).not.toHaveBeenCalled();
  });

  it('HTML instead of audio → notAudio', async () => {
    const { net } = client([{ status: 206, headers: { 'Content-Type': 'text/html' } }]);
    expect((await settle(probe(net, 'https://cdn.example/a.mp3'))).error.kind).toBe('notAudio');
  });
});

describe('probe (HLS)', () => {
  const M3U8 = 'https://media.example/RJ0001.m3u8';
  const playlist = ['#EXTM3U', '#EXT-X-TARGETDURATION:10', '#EXTINF:10.0,', 'seg0.ts', '#EXTINF:5.5,', 'seg1.ts', '#EXT-X-ENDLIST'].join(String.fromCharCode(10));

  it('reads the playlist in one request, no Range, adapter headers passed through', async () => {
    const { net, fn, calls } = client([
      { status: 200, headers: { 'Content-Type': 'application/vnd.apple.mpegurl' }, body: playlist },
    ]);
    const r = (await settle(probe(net, M3U8, { headers: { Referer: 'https://site.example/' } }))).value!;
    expect(fn).toHaveBeenCalledTimes(1);
    expect(calls[0].url).toBe(M3U8);
    expect(calls[0].headers.Range).toBeUndefined();
    expect(calls[0].headers.Referer).toBe('https://site.example/');
    expect(r).toEqual({ kind: 'hls', master: false, durationSec: 15.5 });
  });

  it('accepts a playlist served as text/plain or octet-stream', async () => {
    for (const type of ['text/plain', 'application/octet-stream', 'application/x-mpegURL']) {
      const { net } = client([{ status: 200, headers: { 'Content-Type': type }, body: playlist }]);
      expect((await settle(probe(net, M3U8))).value?.kind).toBe('hls');
    }
  });

  it('HTML instead of a playlist → notAudio, no retry', async () => {
    const { net, fn } = client([{ status: 200, headers: { 'Content-Type': 'text/html' }, body: '<html>' }]);
    expect((await settle(probe(net, M3U8))).error.kind).toBe('notAudio');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('body that is not #EXTM3U → notAudio', async () => {
    const { net } = client([{ status: 200, headers: { 'Content-Type': 'text/plain' }, body: 'nope' }]);
    expect((await settle(probe(net, M3U8))).error.kind).toBe('notAudio');
  });

  it('403 (e.g. missing Referer / block page) → forbidden after exactly 1 request', async () => {
    const { net, fn } = client([{ status: 403, headers: { 'Content-Type': 'text/html' } }]);
    expect((await settle(probe(net, M3U8))).error.kind).toBe('forbidden');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('Cloudflare challenge (rule 9)', () => {
  it('403 with cf-mitigated: challenge → challenge error after exactly 1 request', async () => {
    const { net, fn } = client([{ status: 403, headers: { 'cf-mitigated': 'challenge' } }]);
    const r = await settle(net.get(A));
    expect(r.error.kind).toBe('challenge');
    expect(r.error.info.url).toBe(A);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('503 challenge is not retried and does not move the breaker', async () => {
    const { net, fn } = client([{ status: 503, headers: { 'cf-mitigated': 'challenge' } }]);
    expect((await settle(net.get(A))).error.kind).toBe('challenge');
    expect((await settle(net.get(A))).error.kind).toBe('challenge');
    expect(fn).toHaveBeenCalledTimes(2);
    expect(net.backoff.openUntil('a.example')).toBeFalsy();
  });
});

describe('page cache size cap', () => {
  it('evicts least-recently-used pages once total text passes the cap', async () => {
    const big = 'x'.repeat(PAGE_CACHE_MAX_CHARS * 0.375);
    const urls = ['https://a.example/1', 'https://a.example/2', 'https://a.example/3', 'https://a.example/4'];
    const { net, fn } = client([{ status: 200, body: big }]);
    for (const u of urls) await settle(net.get(u, { cache: true }));
    expect(fn).toHaveBeenCalledTimes(4);
    // 4 × 0.375 of the cap: the oldest two are gone, the newest two are still cached.
    await settle(net.get(urls[3], { cache: true }));
    await settle(net.get(urls[2], { cache: true }));
    expect(fn).toHaveBeenCalledTimes(4);
    await settle(net.get(urls[0], { cache: true }));
    expect(fn).toHaveBeenCalledTimes(5);
  });
});

describe('policy', () => {
  it('adapters can only tighten the defaults', () => {
    const loose = mergePolicy({ minIntervalMs: 10, jitterMs: 0, dailyBudget: 10_000, pageCacheTtlMs: 1 });
    expect(loose).toEqual(DEFAULT_POLICY);
    const strict = mergePolicy({ minIntervalMs: 5000, dailyBudget: 100 });
    expect(strict.minIntervalMs).toBe(5000);
    expect(strict.dailyBudget).toBe(100);
  });
});

describe('two clients on one storage', () => {
  it('prefixedKV keeps their breaker and budget state apart across restarts', async () => {
    const shared = memoryKV();
    const a = client([{ status: 200, body: 'ok' }], {}, shared);
    const b = client([{ status: 200, body: 'ok' }], {}, prefixedKV(shared, 'site'));
    await settle(a.net.get(A));
    await settle(b.net.get(A));
    await settle(b.net.get(A2));
    for (let i = 0; i < 4; i++) b.net.backoff.on429('a.example', null);
    await jest.advanceTimersByTimeAsync(10);
    expect([...shared.data.keys()].some((k) => k.startsWith('onsei:site:net:'))).toBe(true);

    const a2 = client([ok], {}, shared);
    const b2 = client([ok], {}, prefixedKV(shared, 'site'));
    await a2.net.ready;
    await b2.net.ready;
    expect(a2.net.budget.used('a.example')).toBe(1);
    expect(b2.net.budget.used('a.example')).toBe(2);
    expect(a2.net.backoff.openUntil('a.example')).toBeFalsy();
    expect(b2.net.backoff.openUntil('a.example')).toBeTruthy();
  });
});

describe('response size cap (D62)', () => {
  it('refuses a body that announces more than the cap, without reading it, retrying or opening the breaker', async () => {
    const { net, fn } = client([{ status: 200, headers: { 'content-length': String(MAX_RESPONSE_BYTES + 1), 'content-type': 'video/mp4' }, body: 'x' }]);
    const r = await settle(net.get('https://v.example/x.m3u8'));
    expect(r.error?.kind).toBe('http');
    expect(r.error?.info.status).toBe(413);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(net.backoff.openUntil('v.example')).toBe(0);
  });

  it('reads normal and unannounced sizes as before', async () => {
    const { net } = client([{ status: 200, headers: { 'content-length': '12' }, body: '#EXTM3U\nabc' }, { status: 200, body: 'no length' }]);
    expect((await settle(net.get('https://v.example/a.m3u8'))).value?.text).toBe('#EXTM3U\nabc');
    expect((await settle(net.get('https://v.example/b'))).value?.text).toBe('no length');
  });
});
