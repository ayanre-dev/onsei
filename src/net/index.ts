// App-wide network client. Wires the pure client to AsyncStorage, NetInfo and settings.

import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import { settings } from '../store/settings';
import { createNetClient } from './client';

export async function connectivity() {
  const s = await NetInfo.fetch();
  return {
    online: s.isConnected !== false && s.isInternetReachable !== false,
    cellular: s.type === 'cellular',
  };
}

/** Wake jitter for any client: never fire a burst when the app returns or the network comes back. */
export function wireWake(client: { noteWake(): void }): void {
  AppState.addEventListener('change', (s) => {
    if (s === 'active') client.noteWake();
  });
  let wasOnline = true;
  NetInfo.addEventListener((s) => {
    const online = s.isConnected !== false;
    if (online && !wasOnline) client.noteWake();
    wasOnline = online;
  });
}

export const net = createNetClient({
  kv: AsyncStorage,
  connectivity,
  allowCellular: () => settings.get().allowCellular,
  userBudget: () => settings.get().dailyBudget,
});

wireWake(net);
