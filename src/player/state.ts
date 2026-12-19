import type { NetInfoStateType } from '@react-native-community/netinfo';
import { useSyncExternalStore } from 'react';
import type { AppError } from '../errors';
import type { Chapter } from '../types';

export interface LoadedStream {
  itemId: string;
  mediaUrl: string;
  networkType?: NetInfoStateType;
  recovered?: boolean;
}

/** What the player is doing right now (not persisted). */
export interface NowPlaying {
  itemId: string | null;
  stream: LoadedStream | null;
  chapters: Chapter[];
  duration: number;
  position: number;
  /** Seconds downloaded so far (from the start of the track), as AVPlayer reports it. */
  buffered: number;
  loading: boolean;
  error: AppError | null;
  /** "Server asked to slow down — retrying at …" */
  waitingUntil: number | null;
}

let state: NowPlaying = {
  itemId: null,
  stream: null,
  chapters: [],
  duration: 0,
  position: 0,
  buffered: 0,
  loading: false,
  error: null,
  waitingUntil: null,
};
const listeners = new Set<() => void>();

export const player = {
  get: () => state,
  set(p: Partial<NowPlaying>) {
    state = { ...state, ...p };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

/** The native queue matches the work shown in the player and its controls are available. */
export function activeStream(state: NowPlaying): LoadedStream | null {
  return state.loading || state.stream?.itemId !== state.itemId ? null : state.stream;
}

export function usePlayer<R>(select: (s: NowPlaying) => R): R {
  return useSyncExternalStore(player.subscribe, () => select(player.get()));
}
