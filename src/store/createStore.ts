import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/** Minimal persisted store: get / set / subscribe, plus a React hook. */
export function createStore<T extends object>(key: string, initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();

  const store = {
    get: () => state,
    set(patch: Partial<T> | ((s: T) => Partial<T>)) {
      const p = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...p };
      listeners.forEach((l) => l());
      AsyncStorage.setItem(key, JSON.stringify(state)).catch(() => {});
    },
    async load() {
      try {
        const raw = await AsyncStorage.getItem(key);
        if (raw) state = { ...initial, ...JSON.parse(raw) };
      } catch {
        // keep defaults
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
