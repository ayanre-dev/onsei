// App-wide network client. Wires the pure client to AsyncStorage, NetInfo and settings.

import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import { settings } from '../store/settings';
import { createNetClient } from './client';

export const net = createNetClient({
  kv: AsyncStorage,
  connectivity: async () => {
    const s = await NetInfo.fetch();
    return {
      online: s.isConnected !== false && s.isInternetReachable !== false,
      cellular: s.type === 'cellular',
    };
  },
  allowCellular: () => settings.get().allowCellular,
  userBudget: () => settings.get().dailyBudget,
});

// Jitter on wake: never fire a burst when the app returns or the network comes back.
AppState.addEventListener('change', (s) => {
  if (s === 'active') net.noteWake();
});
let wasOnline = true;
NetInfo.addEventListener((s) => {
  const online = s.isConnected !== false;
  if (online && !wasOnline) net.noteWake();
  wasOnline = online;
});
