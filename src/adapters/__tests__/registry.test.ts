import { mergePolicy } from '../../net/policy';
import { DEFAULT_POLICY } from '../../net/defaults';

import { adapterFor, adapters } from '../registry';

it('generic is last and catches direct links', () => {
  expect(adapters[adapters.length - 1].id).toBe('generic');
  expect(adapterFor('https://x.example/a.mp3').id).toBe('generic');
});

it('every adapter policy is at least as strict as the defaults', () => {
  for (const a of adapters) {
    const p = mergePolicy(a.policy);
    expect(p.minIntervalMs).toBeGreaterThanOrEqual(DEFAULT_POLICY.minIntervalMs);
    expect(p.dailyBudget).toBeLessThanOrEqual(DEFAULT_POLICY.dailyBudget);
    expect(p.maxConcurrent).toBe(1);
  }
});

it('generic resolve accepts an undecodable filename without changing the URL', async () => {
  const url = 'https://x.example/100%.mp3';
  expect(await adapterFor(url).resolve(url, {
    net: { get: jest.fn() },
    session: {} as never,
    transport: 'native',
    bypassCache: false,
  })).toEqual({ title: '100%', mediaUrl: url });
});

it('generic resolve makes no request', async () => {
  const net = { get: jest.fn() };
  const r = await adapterFor('https://x.example/My%20Show.mp3').resolve('https://x.example/My%20Show.mp3', {
    net,
    session: {} as never,
    transport: 'native',
    bypassCache: false,
  });
  expect(r).toEqual({ title: 'My Show', mediaUrl: 'https://x.example/My%20Show.mp3' });
  expect(net.get).not.toHaveBeenCalled();
});
