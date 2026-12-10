// The work's images (cover first): a strip of small thumbnails on the item screen, and a
// full-screen viewer (swipe between images, pinch to zoom, swipe down to close).
// Every image goes through Thumb, so the censor setting and long-press peek apply here too.
// The viewer renders only the image on screen and its neighbours, so nothing far ahead loads.

import { useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { c, pad, radius } from '../theme';
import { clampAspect, THUMB_ASPECT } from './censor';
import { Thumb } from './Thumb';
import { useT } from '../i18n';

const STRIP_H = 66;

export function GalleryStrip({ images, title, onOpen }: { images: string[]; title: string; onOpen: (index: number) => void }) {
  return (
    <FlatList
      horizontal
      data={images}
      keyExtractor={(u, i) => `${i}-${u}`}
      showsHorizontalScrollIndicator={false}
      initialNumToRender={5}
      contentContainerStyle={{ gap: 8 }}
      renderItem={({ item, index }) => (
        <Thumb uri={item} title={title} style={s.stripThumb} onPress={() => onOpen(index)} />
      )}
    />
  );
}

function Page({ uri, title, width, height }: { uri: string; title: string; width: number; height: number }) {
  const [aspect, setAspect] = useState(THUMB_ASPECT);
  // The box takes the image's own shape (capped), so the whole image shows, never cropped.
  const w = Math.min(width, height * aspect);
  return (
    <ScrollView
      style={{ width, height }}
      contentContainerStyle={s.page}
      maximumZoomScale={4}
      minimumZoomScale={1}
      centerContent
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
    >
      <Thumb uri={uri} title={title} style={{ width: w, aspectRatio: aspect }} onAspect={(a) => setAspect(clampAspect(a, 0.3, 4))} />
    </ScrollView>
  );
}

export function GalleryViewer({
  images,
  title,
  start,
  onClose,
}: {
  images: string[];
  title: string;
  /** Index to open at; null = closed. */
  start: number | null;
  onClose: () => void;
}) {
  const t = useT();
  const { width, height } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const pageH = height - 140;
  return (
    <Modal visible={start !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} onShow={() => setIndex(start ?? 0)}>
      <View style={s.viewer}>
        <View style={s.top}>
          <Text style={s.count}>
            {index + 1} / {images.length}
          </Text>
          <Pressable onPress={onClose} hitSlop={12} style={s.close}>
            <Text style={s.closeText}>{t('done')}</Text>
          </Pressable>
        </View>
        {start !== null && (
          <FlatList
            horizontal
            pagingEnabled
            data={images}
            keyExtractor={(u, i) => `${i}-${u}`}
            initialScrollIndex={start}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            initialNumToRender={1}
            windowSize={3}
            maxToRenderPerBatch={1}
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item }) => <Page uri={item} title={title} width={width} height={pageH} />}
          />
        )}
        <Text style={s.hint}>{t('gal.hint')}</Text>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  stripThumb: { height: STRIP_H, aspectRatio: THUMB_ASPECT, borderRadius: radius },
  viewer: { flex: 1, backgroundColor: c.bg },
  top: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: pad },
  count: { color: c.accent, fontSize: 14 },
  close: { paddingVertical: 6 },
  closeText: { color: c.text, fontSize: 16, fontWeight: '600' },
  page: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  hint: { color: c.faint, fontSize: 12, textAlign: 'center', paddingVertical: 16 },
});
