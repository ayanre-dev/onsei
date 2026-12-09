// The only place a thumbnail is drawn (CLAUDE.md 5.6, D31).
// 0 % clear · 1–99 % a mosaic of square blocks · 100 % no image at all (never downloaded) ·
// long-press to peek. The mosaic is built from a blurhash of the image (expo-image computes it
// natively), sampled at block centres: hard-edged squares, not a soft blur.
// Site thumbnails are DLsite main images, 4:3 (THUMB_ASPECT); onAspect reports the real ratio once known.

import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { thumbHeaders } from '../store/catalog';
import { useStore } from '../store/createStore';
import { settings } from '../store/settings';
import { c } from '../theme';
import { censorLevel, coverCrop, hashComponents, mosaicColors } from './censor';

/** Width / height of the site's thumbnails (DLsite main images are 560×420; the site shows them at 190×142). */
export const THUMB_ASPECT = 4 / 3;

interface Hashed {
  hash: string;
  aspect: number;
}

// Hashes are tiny; keep the recent ones so scrolling back doesn't recompute them.
const MEMO_MAX = 300;
const done = new Map<string, Hashed | null>();
const pending = new Map<string, Promise<Hashed | null>>();

function hashFor(uri: string, blocks: number): Promise<Hashed | null> {
  const key = `${blocks}|${uri}`;
  const p0 = pending.get(key);
  if (p0) return p0;
  const p = (async () => {
    // Same image request as the clear thumbnail (same headers, same disk cache), decoded small.
    const ref = await Image.loadAsync({ uri, headers: thumbHeaders() }, { maxWidth: 96, maxHeight: 96 });
    try {
      const aspect = ref.height > 0 ? ref.width / ref.height : 1;
      const hash = await Image.generateBlurhashAsync(ref, hashComponents(blocks, aspect));
      return hash ? { hash, aspect } : null;
    } finally {
      ref.release();
    }
  })()
    .catch(() => null)
    .then((v) => {
      pending.delete(key);
      if (done.size >= MEMO_MAX) done.delete(done.keys().next().value as string);
      done.set(key, v);
      return v;
    });
  pending.set(key, p);
  return p;
}

function Mosaic({ uri, blocks, onAspect }: { uri: string; blocks: number; onAspect?: (a: number) => void }) {
  const key = `${blocks}|${uri}`;
  const [loaded, setLoaded] = useState<{ key: string; value: Hashed | null } | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const value = done.has(key) ? done.get(key) : loaded?.key === key ? loaded.value : undefined;
  const aspect = value?.aspect;
  useEffect(() => {
    if (aspect) onAspect?.(aspect);
  }, [aspect, onAspect]);

  useEffect(() => {
    if (done.has(key)) return;
    let live = true;
    void hashFor(uri, blocks).then((v) => live && setLoaded({ key, value: v }));
    return () => {
      live = false;
    };
  }, [key, uri, blocks]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!box || box.w !== width || box.h !== height) setBox({ w: width, h: height });
  };

  const grid =
    value && box && box.w > 0 && box.h > 0
      ? mosaicColors(
          value.hash,
          blocks,
          Math.max(1, Math.round((blocks * box.h) / box.w)),
          coverCrop(value.aspect, box.w / box.h),
        )
      : null;

  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout}>
      {grid?.map((row, r) => (
        <View key={r} style={s.row}>
          {row.map((color, i) => (
            <View key={i} style={{ flex: 1, backgroundColor: color }} />
          ))}
        </View>
      ))}
    </View>
  );
}

export function Thumb({
  uri,
  title,
  style,
  onPress,
  onAspect,
}: {
  uri?: string;
  title: string;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  /** Called with the image's real width/height once it is known (never at 100 %: nothing loads). */
  onAspect?: (aspect: number) => void;
}) {
  const censor = useStore(settings, (s) => s.thumbCensor);
  const [peek, setPeek] = useState(false);
  const level = censorLevel(censor, peek);
  const letter = (title.trim()[0] ?? '?').toUpperCase();

  return (
    <Pressable
      style={[s.box, style]}
      onPress={onPress}
      onLongPress={() => uri && setPeek(true)}
      onPressOut={() => setPeek(false)}
      delayLongPress={250}
    >
      {!uri || level.kind === 'none' ? (
        <View style={s.tile}>
          <Text style={s.letter}>{letter}</Text>
        </View>
      ) : level.kind === 'clear' ? (
        <Image
          source={{ uri, headers: thumbHeaders() }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="disk"
          recyclingKey={uri}
          transition={0}
          onLoad={(e) => {
            const { width, height } = e.source;
            if (width > 0 && height > 0) onAspect?.(width / height);
          }}
        />
      ) : (
        <Mosaic uri={uri} blocks={level.blocks} onAspect={onAspect} />
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: c.raised, overflow: 'hidden' },
  row: { flex: 1, flexDirection: 'row' },
  tile: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: c.raised },
  letter: { color: c.faint, fontSize: 28, fontWeight: '600' },
});
