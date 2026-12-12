// Learning old library works from pages already saved on the phone (D64): zero requests.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { learnFromSavedPages } from '../catalog';
import { library } from '../library';
import { taste } from '../taste';
import { workKey } from '../tasteMath';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) },
}));

const mockSaved: Record<string, { text: string; savedAt?: number }> = {};
const mockGet = jest.fn();
jest.mock('../../site', () => ({
  catalogAdapter: jest.requireActual('../../adapters/japaneseasmr').default,
  bridge: { isSiteUrl: () => true },
  siteNet: { savedPage: (u: string) => mockSaved[u], get: (...a: unknown[]) => mockGet(...a) },
  openCheck: jest.fn(),
}));


const H = 'https://japaneseasmr.com/';
const page = (n: string) => readFileSync(join(__dirname, '../../adapters/japaneseasmr/__tests__/fixtures', n), 'utf8');
const item = (id: string, url: string) => ({ id, url, title: id, addedAt: 1_700_000_000_000 });

beforeEach(() => {
  jest.useFakeTimers();
  for (const k of Object.keys(mockSaved)) delete mockSaved[k];
  taste.set({ works: {}, seen: {} });
});
afterEach(() => jest.useRealTimers());

async function run() {
  const p = learnFromSavedPages();
  await jest.runAllTimersAsync();
  return p;
}

it('learns saved and played works from their saved pages, sends nothing, skips the rest', async () => {
  mockSaved[`${H}152833/`] = { text: page('item-1.html'), savedAt: 1_750_000_000_000 };
  mockSaved[`${H}153114/`] = { text: page('item-2.html'), savedAt: 1_760_000_000_000 };
  mockSaved[`${H}999/`] = { text: '<html>not an item</html>' };
  library.set({
    items: [item('a', `${H}152833/`), item('b', `${H}153114/`), item('c', `${H}999/`), item('d', `${H}555/`), item('e', 'https://x.com/a.mp3'), item('f', `${H}1/`)],
    playlists: [{ id: 'later', name: '', system: 'later', itemIds: ['a', 'c', 'd', 'e'], createdAt: 0 }],
    recent: ['b'],
    positions: { b: 1200 },
  } as never);

  expect(await run()).toBe(2);
  expect(mockGet).not.toHaveBeenCalled();
  const w1 = taste.get().works[workKey(`${H}152833/`)];
  expect(w1.tags.length).toBeGreaterThan(0);
  expect(w1.related).toHaveLength(4);
  expect(w1.openedAt).toBe(1_750_000_000_000); // dated when the page was saved, not now
  const w2 = taste.get().works[workKey(`${H}153114/`)];
  expect(w2.maxPos).toBe(1200); // where they'd got to
  // Unreadable copy, no copy, a direct link, and a work in no list: nothing learned.
  expect(Object.keys(taste.get().works)).toHaveLength(2);

  // Next launch: already learned, nothing to do.
  expect(await run()).toBe(0);
});
