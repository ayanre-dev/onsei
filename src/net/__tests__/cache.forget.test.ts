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
