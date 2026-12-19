import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { guardedSeek } from '../player/seek';
import { c } from '../theme';

export const fmtTime = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

const MARKS_MAX = 30;

/** Seeks on release only. Disabled until duration is known. */
export function Scrubber({
  position,
  duration,
  buffered = 0,
  marks,
}: {
  position: number;
  duration: number;
  buffered?: number;
  /** Track starts (seconds), shown as small breaks in the bar. */
  marks?: number[];
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const width = useSharedValue(1);
  const last = useSharedValue(0);
  const enabled = duration > 0;

  const secondsAt = (x: number) => Math.max(0, Math.min(1, x / width.get())) * duration;
  const move = (x: number) => {
    const sec = secondsAt(x);
    last.set(sec);
    setDrag(sec);
  };
  // Distance 0: the bar takes the finger at once, before the player panel's own swipe can.
  const pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(enabled)
    .minDistance(0)
    .onBegin((e) => move(e.x))
    .onUpdate((e) => move(e.x))
    .onEnd((_, success) => {
      if (success) guardedSeek(last.get());
    })
    .onFinalize(() => setDrag(null));
  const tap = Gesture.Tap()
    .runOnJS(true)
    .enabled(enabled)
    .onEnd((e, success) => {
      if (success) guardedSeek(secondsAt(e.x));
    });

  const shown = drag ?? position;
  const frac = enabled ? Math.min(1, shown / duration) : 0;
  const bufFrac = enabled ? Math.min(1, Math.max(0, buffered / duration)) : 0;

  // With very many tracks the breaks would eat the bar: leave them out.
  const breaks = enabled && marks && marks.length <= MARKS_MAX ? marks.filter((m) => m > 1 && m < duration - 1) : [];

  return (
    <View style={{ opacity: enabled ? 1 : 0.4 }}>
      <GestureDetector gesture={Gesture.Race(pan, tap)}>
      <View
        style={s.hit}
        collapsable={false}
        onLayout={(e) => {
          width.set(e.nativeEvent.layout.width || 1);
        }}
      >
        <View style={s.track} pointerEvents="none">
          {/* Lighter strip: how far ahead the audio is already downloaded. */}
          <View style={[s.buffer, { width: `${bufFrac * 100}%` }]} />
          <View style={[s.fill, { width: `${frac * 100}%` }]} />
          {breaks.map((m, i) => (
            <View key={`${i}-${m}`} style={[s.mark, { left: `${(m / duration) * 100}%` }]} />
          ))}
        </View>
        <View style={[s.knob, drag != null && s.knobOn, { left: `${frac * 100}%` }]} pointerEvents="none" />
      </View>
      </GestureDetector>
      <View style={s.times}>
        <Text style={s.time}>{fmtTime(shown)}</Text>
        <Text style={s.time}>{enabled ? `-${fmtTime(duration - shown)}` : '--:--'}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  hit: { height: 36, justifyContent: 'center' },
  track: { height: 6, backgroundColor: c.border, borderRadius: 3, overflow: 'hidden' },
  buffer: { position: 'absolute', left: 0, top: 0, height: 6, backgroundColor: c.faint },
  fill: { height: 6, backgroundColor: c.text },
  mark: { position: 'absolute', top: 0, width: 2, height: 6, marginLeft: -1, backgroundColor: c.bg },
  knob: {
    position: 'absolute',
    width: 14,
    height: 14,
    marginLeft: -7,
    borderRadius: 7,
    backgroundColor: c.text,
  },
  knobOn: { transform: [{ scale: 1.5 }] },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: c.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
});
