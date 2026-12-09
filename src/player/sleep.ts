// Sleep timer: stop after N minutes, or at the end of the current chapter, with a short fade-out.
// Runs in the app (RNTP's own sleep timer isn't available on iOS). Makes no network requests.
// Ticks once a second only while a timer is set; the playback service also ticks it on every
// progress event, so it keeps working while the app plays in the background.

import { useSyncExternalStore } from 'react';
import TrackPlayer from 'react-native-track-player';
import { CHAPTER_FADE_SEC, chapterEnd, fadeVolume, SEEK_JUMP_SEC, TIME_FADE_SEC } from './sleepMath';
import { player } from './state';

export type SleepMode = 'off' | 'time' | 'chapter';

export interface SleepState {
  mode: SleepMode;
  /** time: wall-clock ms when playback stops. */
  endsAt: number | null;
  /** chapter: track position (s) where playback stops. */
  endAt: number | null;
  /** Seconds left, for display (updated every tick). */
  remaining: number | null;
}

const OFF: SleepState = { mode: 'off', endsAt: null, endAt: null, remaining: null };
let state: SleepState = OFF;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let volume = 1;
let lastPos = 0;
let stopping = false;
let itemAtStart: string | null = null;

function set(next: SleepState) {
  state = next;
  listeners.forEach((l) => l());
}

function setVolume(v: number) {
  if (Math.abs(v - volume) < 0.02 && v !== 0 && v !== 1) return;
  if (v === volume) return;
  volume = v;
  TrackPlayer.setVolume(v).catch(() => {});
}

function stopTicking() {
  if (timer) clearInterval(timer);
  timer = null;
}

function startTicking() {
  stopTicking();
  timer = setInterval(sleepTick, 1000);
}

async function finish() {
  if (stopping) return;
  stopping = true;
  stopTicking();
  try {
    await TrackPlayer.pause();
  } catch {
    // nothing playing
  }
  // Restore the volume after pausing, so the next Play isn't silent.
  volume = 0;
  setVolume(1);
  set(OFF);
  stopping = false;
}

/** One check. Called every second while a timer is set, and on every playback progress event. */
export function sleepTick(): void {
  if (state.mode === 'off' || stopping) return;
  const p = player.get();

  if (state.mode === 'chapter' && p.itemId !== itemAtStart) {
    cancelSleep(); // a different track started: "end of this chapter" no longer means anything
    return;
  }

  if (state.mode === 'time' && state.endsAt != null) {
    const remaining = (state.endsAt - Date.now()) / 1000;
    if (remaining <= 0) return void finish();
    setVolume(fadeVolume(remaining, TIME_FADE_SEC));
    set({ ...state, remaining });
    return;
  }

  if (state.mode === 'chapter') {
    let endAt = state.endAt;
    // After a seek, follow the chapter the person moved to.
    if (Math.abs(p.position - lastPos) > SEEK_JUMP_SEC || endAt == null) {
      endAt = chapterEnd(p.chapters, p.position, p.duration);
    }
    lastPos = p.position;
    if (endAt == null) return void set({ ...state, endAt: null, remaining: null });
    const remaining = endAt - p.position;
    if (remaining <= 0.3) return void finish();
    setVolume(fadeVolume(remaining, CHAPTER_FADE_SEC));
    set({ ...state, endAt, remaining });
  }
}

export function startSleepMinutes(minutes: number): void {
  const endsAt = Date.now() + minutes * 60_000;
  setVolume(1);
  set({ mode: 'time', endsAt, endAt: null, remaining: minutes * 60 });
  startTicking();
}

/** Stop at the end of the chapter playing now (end of the track if it has no chapters). */
export function startSleepChapter(): boolean {
  const p = player.get();
  if (!p.itemId) return false;
  const endAt = chapterEnd(p.chapters, p.position, p.duration);
  itemAtStart = p.itemId;
  lastPos = p.position;
  setVolume(1);
  set({ mode: 'chapter', endsAt: null, endAt, remaining: endAt != null ? endAt - p.position : null });
  startTicking();
  return true;
}

export function cancelSleep(): void {
  stopTicking();
  setVolume(1);
  set(OFF);
}

export const sleepStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

export function useSleep(): SleepState {
  return useSyncExternalStore(sleepStore.subscribe, sleepStore.get);
}
