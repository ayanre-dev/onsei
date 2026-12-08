import { createSeekGuard } from '../seekGuard';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('10 fast taps → at most one seek per second, last target wins', () => {
  const seeks: { at: number; sec: number }[] = [];
  const seek = createSeekGuard((sec) => seeks.push({ at: Date.now(), sec }), 1000);
  for (let i = 0; i < 10; i++) {
    seek(i * 10);
    jest.advanceTimersByTime(50);
  }
  jest.advanceTimersByTime(2000);
  expect(seeks.map((s) => s.sec)).toEqual([0, 90]);
  expect(seeks[1].at - seeks[0].at).toBeGreaterThanOrEqual(1000);
});

it('spaced-out seeks go through immediately', () => {
  const seeks: number[] = [];
  const seek = createSeekGuard((sec) => seeks.push(sec), 1000);
  seek(1);
  jest.advanceTimersByTime(1500);
  seek(2);
  expect(seeks).toEqual([1, 2]);
});
