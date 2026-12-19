import NetInfo, { NetInfoStateType } from '@react-native-community/netinfo';
import TrackPlayer, { Event, State } from 'react-native-track-player';
import { notAudio } from '../../errors';
import { net } from '../../net';
import { probe, type ProbeResult } from '../../net/probe';
import { getItem, library } from '../../store/library';
import { settings } from '../../store/settings';
import { cancelLoad, onPlaybackError, playItem } from '../loadItem';
import { guardedSeek } from '../seek';
import service from '../service';
import { player } from '../state';
import { resumePlayback } from '../streamGuard';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { setItem: jest.fn(async () => {}) },
}));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn() },
  NetInfoStateType: { wifi: 'wifi', cellular: 'cellular' },
}));
jest.mock('react-native-track-player', () => ({
  __esModule: true,
  default: {
    addEventListener: jest.fn(),
    pause: jest.fn(async () => {}),
    reset: jest.fn(async () => {}),
    add: jest.fn(async () => {}),
    play: jest.fn(async () => {}),
    getPlaybackState: jest.fn(async () => ({ state: 'playing' })),
    seekTo: jest.fn(async () => {}),
  },
  TrackType: { HLS: 'hls' },
  Event: {
    RemotePlay: 'play', RemotePause: 'pause', RemoteNext: 'next', RemotePrevious: 'previous',
    RemoteSeek: 'seek', RemoteJumpForward: 'forward', RemoteJumpBackward: 'back',
    RemoteDuck: 'duck', PlaybackProgressUpdated: 'progress', PlaybackState: 'state', PlaybackError: 'error',
  },
  State: { Paused: 'paused', Stopped: 'stopped', Ended: 'ended', Error: 'error' },
}));
jest.mock('../../net', () => ({
  net: { subscribe: () => () => {}, noteWake: jest.fn(), backoff: { openUntil: jest.fn(() => 0) } },
}));
jest.mock('../../net/probe', () => ({ probe: jest.fn() }));
jest.mock('../../store/catalog', () => ({ isCatalogPage: () => false }));
jest.mock('../../store/stats', () => ({ statsFinished: jest.fn(), statsListened: jest.fn() }));
jest.mock('../../store/taste', () => ({ tasteProgress: jest.fn() }));

const a = { id: 'a', url: 'https://a.test/audio.m3u8', title: 'A', addedAt: 1 };
const b = { id: 'b', url: 'https://b.test/audio.m3u8', title: 'B', addedAt: 2 };
const result: ProbeResult = { kind: 'hls', master: false, durationSec: 300 };
const probeMock = jest.mocked(probe);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function network(type: NetInfoStateType) {
  jest.mocked(NetInfo.fetch).mockResolvedValue({ type, isConnected: true, isInternetReachable: true } as Awaited<ReturnType<typeof NetInfo.fetch>>);
}

beforeEach(() => {
  jest.clearAllMocks();
  network(NetInfoStateType.wifi);
  probeMock.mockResolvedValue(result);
  library.set({ items: [a, b], positions: {}, recent: [] });
  settings.set({ allowCellular: false });
  player.set({ itemId: null, stream: null, position: 0, duration: 0, loading: false, error: null });
});

it('keeps old native progress out of the new work while its probe is pending or failed', async () => {
  await service();
  const events = new Map(jest.mocked(TrackPlayer.addEventListener).mock.calls);
  await playItem(a.id);
  events.get(Event.PlaybackProgressUpdated)?.({ position: 80, duration: 301, buffered: 150 });

  const waiting = deferred<ProbeResult>();
  probeMock.mockReturnValueOnce(waiting.promise);
  const next = playItem(b.id);
  events.get(Event.PlaybackProgressUpdated)?.({ position: 81, duration: 301, buffered: 150 });
  events.get(Event.PlaybackState)?.({ state: State.Paused });
  expect(player.get().position).toBe(0);
  expect(getItem(b.id)?.duration).toBeUndefined();
  expect(library.get().positions).toEqual({ a: 80 });

  waiting.reject(notAudio('b.test'));
  await next;
  await resumePlayback();
  expect(TrackPlayer.pause).toHaveBeenCalledTimes(1);
  expect(TrackPlayer.play).toHaveBeenCalledTimes(1);
  expect(player.get()).toMatchObject({ itemId: b.id, error: { kind: 'notAudio' } });
});

it('finishes a superseded native add before resetting and only plays the latest work', async () => {
  const adding = deferred<number>();
  const started = deferred<void>();
  jest.mocked(TrackPlayer.add).mockImplementationOnce(() => {
    started.resolve();
    return adding.promise;
  });
  const first = playItem(a.id);
  await started.promise;
  const second = playItem(b.id);
  expect(TrackPlayer.reset).toHaveBeenCalledTimes(1);
  adding.resolve(0);
  await Promise.all([first, second]);

  expect(TrackPlayer.reset).toHaveBeenCalledTimes(2);
  expect(jest.mocked(TrackPlayer.add).mock.calls.map(([track]) => track)).toEqual([
    expect.objectContaining({ url: a.url }),
    expect.objectContaining({ url: b.url }),
  ]);
  expect(TrackPlayer.play).toHaveBeenCalledTimes(1);
  expect(player.get()).toMatchObject({ loading: false, stream: { itemId: b.id } });
  expect(library.get().recent).toEqual([b.id]);
});

it('can cancel a pending load and retry the same work', async () => {
  const waiting = deferred<ProbeResult>();
  const started = deferred<void>();
  probeMock.mockImplementationOnce(() => {
    started.resolve();
    return waiting.promise;
  });
  const first = playItem(a.id);
  await started.promise;
  cancelLoad();
  expect(player.get()).toMatchObject({ loading: false, error: { kind: 'aborted' } });
  waiting.resolve(result);
  await first;
  expect(TrackPlayer.add).not.toHaveBeenCalled();
  await playItem(a.id);
  expect(TrackPlayer.play).toHaveBeenCalledTimes(1);
});

it('drops a trailing seek when another stream takes over before it fires', async () => {
  jest.useFakeTimers();
  try {
    await playItem(a.id);
    guardedSeek(40);
    guardedSeek(90);
    await playItem(b.id);
    jest.advanceTimersByTime(2000);
    expect(TrackPlayer.seekTo).toHaveBeenCalledTimes(1);
    expect(TrackPlayer.seekTo).toHaveBeenCalledWith(40);
  } finally {
    jest.useRealTimers();
  }
});

it('surfaces a native error that occurs during startup without retrying', async () => {
  jest.mocked(TrackPlayer.getPlaybackState).mockResolvedValueOnce({
    state: State.Error, error: { code: 'native-error', message: 'Could not start' },
  });
  await playItem(a.id);
  expect(player.get()).toMatchObject({ loading: false, stream: null, error: { kind: 'player' } });
  expect(probeMock).toHaveBeenCalledTimes(1);
});

it('does not probe again after a playback error on the same network', async () => {
  await playItem(a.id);
  await onPlaybackError();
  expect(probeMock).toHaveBeenCalledTimes(1);
  expect(player.get().error?.kind).toBe('network');
});

it('re-probes once at the saved position on an allowed Wi-Fi/cellular handoff', async () => {
  settings.set({ allowCellular: true });
  await playItem(a.id);
  player.set({ position: 280 });
  network(NetInfoStateType.cellular);
  await onPlaybackError();
  expect(TrackPlayer.seekTo).toHaveBeenCalledWith(280);
  expect(net.noteWake).toHaveBeenCalledTimes(1);
  network(NetInfoStateType.wifi);
  await onPlaybackError();
  expect(probeMock).toHaveBeenCalledTimes(2);
  expect(player.get().error?.kind).toBe('network');
});
