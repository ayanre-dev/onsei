// RNTP's service must be registered before expo-router mounts.
import TrackPlayer from 'react-native-track-player';
import 'expo-router/entry';

TrackPlayer.registerPlaybackService(() => require('./src/player/service').default);
