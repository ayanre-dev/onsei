import AsyncStorage from '@react-native-async-storage/async-storage';
import { createStore } from '../createStore';
import { repairItems, repairPositions } from '../libraryMath';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

describe('library repair', () => {
  const good = { id: 'a', url: 'https://x.test/1/', title: 'One', addedAt: 5, duration: 60, chapters: [{ title: 'T', start: 0 }] };

  test('good items pass through unchanged', () => expect(repairItems([good])).toEqual([good]));
  test('damaged items are repaired or dropped', () => {
    expect(repairItems([null, 3, {}, { id: 'b' }, good, good, { id: 'c', url: 'u', title: null, duration: 'x', thumb: 4, chapters: [null, { start: 'x' }] }])).toEqual([
      good,
      { id: 'c', url: 'u', title: 'u', addedAt: 0 },
    ]);
    expect(repairItems('nope')).toEqual([]);
  });
  test('positions keep only real numbers', () => {
    expect(repairPositions({ a: 3, b: null, c: 'x', d: -1 })).toEqual({ a: 3 });
    expect(repairPositions(null)).toEqual({});
  });
});

describe('store loading', () => {
  const get = AsyncStorage.getItem as jest.Mock;
  beforeEach(() => AsyncStorage.clear());

  test('saved data that cannot be read is never written over', async () => {
    await AsyncStorage.setItem('k1', '{"n":7}');
    get.mockRejectedValueOnce(new Error('io')).mockRejectedValueOnce(new Error('io'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const s = createStore('k1', { n: 0 });
    await s.load();
    s.set({ n: 1 });
    expect(s.get().n).toBe(1);
    expect(await AsyncStorage.getItem('k1')).toBe('{"n":7}');
    warn.mockRestore();
  });
  test('a read that fails once is tried again', async () => {
    await AsyncStorage.setItem('k2', '{"n":7}');
    get.mockRejectedValueOnce(new Error('io'));
    const s = createStore('k2', { n: 0 });
    await s.load();
    expect(s.get().n).toBe(7);
  });
  test('damaged text is kept aside', async () => {
    await AsyncStorage.setItem('k3', '{"n":');
    const s = createStore('k3', { n: 0 });
    await s.load();
    s.set({ n: 2 });
    expect(await AsyncStorage.getItem('k3:damaged')).toBe('{"n":');
    expect(await AsyncStorage.getItem('k3')).toBe('{"n":2}');
  });
});
