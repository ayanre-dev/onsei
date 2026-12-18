import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/** Minimal persisted store: get / set / subscribe, plus a React hook. */
export function createStore<T extends object>(key: string, initial: T) {
  let state = initial;
  let readOnly = false;
  const listeners = new Set<() => void>();

  const store = {
    get: () => state,
    set(patch: Partial<T> | ((s: T) => Partial<T>)) {
      const p = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...p };
      listeners.forEach((l) => l());
      if (!readOnly) AsyncStorage.setItem(key, JSON.stringify(state)).catch(() => {});
    },
    async load() {
      let raw: string | null = null;
      try {
        // One more try: a read that fails once must not cost the saved data.
        raw = await AsyncStorage.getItem(key).catch(() => AsyncStorage.getItem(key));
      } catch (e) {
        // What is stored couldn't be read but may be fine: never write over it in this run.
        console.warn('store read', key, e);
        readOnly = true;
      }
      if (raw) {
        try {
          state = { ...initial, ...JSON.parse(raw) };
        } catch {
          // Unreadable text: start from the defaults, but keep a copy of what was there.
          await AsyncStorage.setItem(`${key}:damaged`, raw).catch(() => {});
        }
      }
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
  return store;
}

export function useStore<T extends object, R>(
  store: { get: () => T; subscribe: (l: () => void) => () => void },
  select: (s: T) => R,
): R {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}
