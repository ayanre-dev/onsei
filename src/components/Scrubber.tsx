import type React from 'react';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { guardedSeek } from '../player/seek';
import { c } from '../theme';

export const fmtTime = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

/** Seeks on release only. Disabled until duration is known. */
export function Scrubber({ position, duration, buffered = 0 }: { position: number; duration: number; buffered?: number }) {
  const [drag, setDrag] = useState<number | null>(null);
  const width = useRef(1);
  const left = useRef(0);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const enabled = duration > 0;

  // Refs are only read inside touch handlers, never during render.
  const toSec = (pageX: number) =>
    Math.max(0, Math.min(1, (pageX - left.current) / width.current)) * duration;
  const touch = {
    onStartShouldSetResponder: () => enabled,
    onMoveShouldSetResponder: () => enabled,
    onResponderGrant: (e: { nativeEvent: { pageX: number } }) => setDrag(toSec(e.nativeEvent.pageX)),
    onResponderMove: (e: { nativeEvent: { pageX: number } }) => setDrag(toSec(e.nativeEvent.pageX)),
    onResponderRelease: (e: { nativeEvent: { pageX: number } }) => {
      guardedSeek(toSec(e.nativeEvent.pageX));
      setDrag(null);
    },
    onResponderTerminate: () => setDrag(null),
  };

  const shown = drag ?? position;
  const frac = enabled ? Math.min(1, shown / duration) : 0;
  const bufFrac = enabled ? Math.min(1, Math.max(0, buffered / duration)) : 0;

  return (
    <View style={{ opacity: enabled ? 1 : 0.4 }}>
      <View
        style={s.hit}
        ref={box}
        onLayout={(e) => {
          width.current = e.nativeEvent.layout.width || 1;
          box.current?.measureInWindow((x: number) => (left.current = x));
        }}
        {...touch}
      >
        <View style={s.track} pointerEvents="none">
          {/* Lighter strip: how far ahead the audio is already downloaded. */}
          <View style={[s.buffer, { width: `${bufFrac * 100}%` }]} />
          <View style={[s.fill, { width: `${frac * 100}%` }]} />
        </View>
        <View style={[s.knob, { left: `${frac * 100}%` }]} pointerEvents="none" />
      </View>
      <View style={s.times}>
        <Text style={s.time}>{fmtTime(shown)}</Text>
        <Text style={s.time}>{enabled ? `-${fmtTime(duration - shown)}` : '--:--'}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  hit: { height: 32, justifyContent: 'center' },
  track: { height: 3, backgroundColor: c.border, borderRadius: 2, overflow: 'hidden' },
  buffer: { position: 'absolute', left: 0, top: 0, height: 3, backgroundColor: c.faint },
  fill: { height: 3, backgroundColor: c.accent },
  knob: {
    position: 'absolute',
    width: 14,
    height: 14,
    marginLeft: -7,
    borderRadius: 7,
    backgroundColor: c.text,
  },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: c.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
});
