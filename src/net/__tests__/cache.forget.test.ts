import { createNetClient } from '../client';
import { memoryKV } from '../persist';

/** A saved page that turns out to be unreadable must not keep failing from the cache. */
describe('forgetting saved pages', () => {
  const setup = () => {
    let calls = 0;
    const net = createNetClient({
      fetch: (async () => {
        calls += 1;
        return new Response(`page ${calls}`, { status: 200, headers: { 'content-type': 'text/html' } });
      }) as unknown as typeof fetch,
      kv: memoryKV(),
      connectivity: async () => ({ online: true, cellular: false }),
      allowCellular: () => true,
      userBudget: () => undefined,
      random: () => 0,
    });
    return { net, calls: () => calls };
  };

  it('forget(url) makes the next open load the page again; clearCache drops all', async () => {
    jest.useFakeTimers();
    const { net, calls } = setup();
    const URL = 'https://example.com/a';
    const get = async () => {
      const p = net.get(URL, { cache: true, policy: { minIntervalMs: 0 } });
      await jest.advanceTimersByTimeAsync(5000);
      return (await p).text;
    };
    expect(await get()).toBe('page 1');
    expect(await get()).toBe('page 1'); // from cache, no request
    expect(calls()).toBe(1);
    net.forget(URL);
    expect(await get()).toBe('page 2');
    net.clearCache();
    expect(await get()).toBe('page 3');
    jest.useRealTimers();
  });
});

/** D56: page 2 of a list must not come from a copy older than the page 1 it continues. */
describe('savedAfter', () => {
  it('uses a fresh copy saved at or after the given time, loads an older one again', async () => {
    jest.useFakeTimers();
    let calls = 0;
    const net = createNetClient({
      fetch: (async () => {
        calls += 1;
        return new Response(`page ${calls}`, { status: 200, headers: { 'content-type': 'text/html' } });
      }) as unknown as typeof fetch,
      kv: memoryKV(),
      connectivity: async () => ({ online: true, cellular: false }),
      allowCellular: () => true,
      userBudget: () => undefined,
      random: () => 0,
    });
    const URL = 'https://example.com/page/2/';
    const get = async (savedAfter?: number) => {
      const p = net.get(URL, { cache: true, policy: { minIntervalMs: 0 }, ...(savedAfter != null ? { savedAfter } : {}) });
      await jest.advanceTimersByTimeAsync(5000);
      return p;
    };
    const first = await get();
    expect(first.text).toBe('page 1');
    const savedAt = Date.now();
    // Not older than the first page: the saved copy is used, no request.
    expect((await get(savedAt - 60_000)).text).toBe('page 1');
    expect(calls).toBe(1);
    // The first page is newer than this copy: loaded again.
    expect((await get(Date.now() + 1)).text).toBe('page 2');
    expect(calls).toBe(2);
    jest.useRealTimers();
  });
});
