// Opens and closes the one player panel (PlayerPanel.tsx) from anywhere. Not a screen: the mini
// player and the full player are the same view at two sizes (D80).

import { useSyncExternalStore } from 'react';
import { playItem } from '../player/loadItem';
import { player } from '../player/state';
import { resumePlayback } from '../player/streamGuard';
import { getItem } from '../store/library';

let open = false;
const listeners = new Set<() => void>();

export const playerPanel = {
  get: () => open,
  set(next: boolean) {
    if (next === open) return;
    open = next;
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

export const usePanelOpen = () => useSyncExternalStore(playerPanel.subscribe, playerPanel.get);

/** Play was pressed on a work: load it (or carry on if it is the one loaded) and open the player. */
export function openPlayer(id: string): void {
  if (!getItem(id)) return;
  const p = player.get();
  if (p.itemId !== id || p.error) void playItem(id);
  else if (!p.loading) void resumePlayback();
  playerPanel.set(true);
}
