// The only place a thumbnail is drawn (CLAUDE.md 5.6, D31).
// 0 % clear · 1–99 % a mosaic of square blocks · 100 % no image at all (never downloaded) ·
// long-press to peek. The mosaic is built from a blurhash of the image (expo-image computes it
// natively), sampled at block centres: hard-edged squares, not a soft blur.
// Site thumbnails are DLsite main images, 4:3 (THUMB_ASPECT); onAspect reports the real ratio once known.

import { Image } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { thumbHeaders } from '../store/catalog';
import { useStore } from '../store/createStore';
import { settings } from '../store/settings';
import { c, outline } from '../theme';
import { censorLevel, coverCrop, hashComponents, mosaicColors } from './censor';
import { useT } from '../i18n';
import { press } from '../haptics';

export { THUMB_ASPECT, clampAspect } from './censor';

interface Hashed {
  hash: string;
  aspect: number;
}

// Hashes are tiny; keep the recent ones so scrolling back doesn't recompute them.
// Failures are NOT kept: a timeout or a refused request is tried again the next time.
const MEMO_MAX = 300;
const done = new Map<string, Hashed>();
const pending = new Map<string, Promise<Hashed | null>>();
/** One automatic retry after a failed image, then a "tap to retry" tile. */
const RETRY_AFTER_MS = 3000;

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
      if (v) {
        if (done.size >= MEMO_MAX) done.delete(done.keys().next().value as string);
        done.set(key, v);
      }
      return v;
    });
  pending.set(key, p);
  return p;
}

function Mosaic({
  uri,
  blocks,
  attempt,
  onAspect,
  onFail,
}: {
  uri: string;
  blocks: number;
  attempt: number;
  onAspect?: (a: number) => void;
  onFail: () => void;
}) {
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
    void hashFor(uri, blocks).then((v) => {
      if (!live) return;
      setLoaded({ key, value: v });
      if (!v) onFail();
    });
    return () => {
      live = false;
    };
    // attempt: a retry runs this again for the same image.
  }, [key, uri, blocks, attempt, onFail]);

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
  onPressIn,
  onPressOut,
  letterSize = 28,
}: {
  uri?: string;
  title: string;
  style?: StyleProp<ViewStyle>;
  onPress?: (e: GestureResponderEvent) => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  /** The letter shown when there is no image. */
  letterSize?: number;
  /** Called with the image's real width/height once it is known (never at 100 %: nothing loads). */
  onAspect?: (aspect: number) => void;
}) {
  const censor = useStore(settings, (s) => s.thumbCensor);
  const t = useT();
  const [peek, setPeek] = useState(false);
  const level = censorLevel(censor, peek);
  const letter = (title.trim()[0] ?? '?').toUpperCase();
  // Failed loads: one automatic retry, then a tile that retries on tap. Reset when the image changes.
  const [fail, setFail] = useState<{ uri?: string; attempt: number; failed: boolean }>({ uri, attempt: 0, failed: false });
  const state = fail.uri === uri ? fail : { uri, attempt: 0, failed: false };
  const onFail = useCallback(() => {
    setFail((f) => {
      const cur = f.uri === uri ? f : { uri, attempt: 0, failed: false };
      return { ...cur, failed: true };
    });
  }, [uri]);
  const retry = useCallback(() => setFail((f) => ({ uri, attempt: (f.uri === uri ? f.attempt : 0) + 1, failed: false })), [uri]);
  useEffect(() => {
    if (!state.failed || state.attempt > 0) return;
    // Random 3–6 s, so several failed images never retry in one burst.
    const t = setTimeout(retry, RETRY_AFTER_MS + Math.random() * RETRY_AFTER_MS);
    return () => clearTimeout(t);
  }, [state.failed, state.attempt, retry]);
  const showRetry = state.failed && state.attempt > 0;

  return (
    <Pressable
      style={[s.box, style]}
      onPress={showRetry ? retry : onPress}
      onLongPress={() => {
        if (!uri) return;
        press();
        setPeek(true);
      }}
      onPressIn={onPressIn}
      onPressOut={() => {
        setPeek(false);
        onPressOut?.();
      }}
      delayLongPress={250}
    >
      {!uri || level.kind === 'none' ? (
        <View style={s.tile}>
          <Text style={[s.letter, { fontSize: letterSize }]}>{letter}</Text>
        </View>
      ) : showRetry ? (
        <View style={s.tile}>
          <Text style={s.retry}>{t('img.failed')}</Text>
        </View>
      ) : level.kind === 'clear' ? (
        <Image
          key={state.attempt}
          source={{ uri, headers: thumbHeaders() }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="disk"
          recyclingKey={uri}
          transition={0}
          onError={onFail}
          onLoad={(e) => {
            const { width, height } = e.source;
            if (width > 0 && height > 0) onAspect?.(width / height);
          }}
        />
      ) : (
        <Mosaic uri={uri} blocks={level.blocks} attempt={state.attempt} onAspect={onAspect} onFail={onFail} />
      )}
      {/* The thin see-through outline (D79), on top of the image, with the cover's own corners. */}
      <View style={[StyleSheet.absoluteFill, outline, { borderRadius: StyleSheet.flatten(style)?.borderRadius }]} pointerEvents="none" />
    </Pressable>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: c.raised, overflow: 'hidden', borderCurve: 'continuous' },
  row: { flex: 1, flexDirection: 'row' },
  tile: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: c.raised },
  letter: { color: c.faint, fontWeight: '600' },
  retry: { color: c.faint, fontSize: 12, textAlign: 'center' },
});
