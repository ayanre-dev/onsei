// An item's description (item screen only, never the player). Collapsed by default: a few lines
// of text and no images. "Show full description" reveals everything, so description images load
// only when the person asks for them (and through the censor setting, like every thumbnail).

import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DescriptionBlock } from '../adapters/types';
import { c, radius } from '../theme';
import { clampAspect, THUMB_ASPECT } from './censor';
import { Thumb } from './Thumb';
import { useT } from '../i18n';

/** Description images can be tall banners; keep them between 2:5 and 3:1 so the page never stretches. */
function DescImage({ url, title }: { url: string; title: string }) {
  const [aspect, setAspect] = useState(THUMB_ASPECT);
  return (
    <Thumb
      uri={url}
      title={title}
      style={[s.image, { aspectRatio: aspect }]}
      onAspect={(a) => setAspect(clampAspect(a, 0.4, 3))}
    />
  );
}

export function Description({ blocks, title }: { blocks: DescriptionBlock[]; title: string }) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const firstText = blocks.find((b) => b.kind === 'text');
  const imageCount = blocks.filter((b) => b.kind === 'image').length;

  if (!open) {
    return (
      <View>
        {firstText?.kind === 'text' ? (
          <Text style={s.text} numberOfLines={5}>
            {firstText.text}
          </Text>
        ) : null}
        <Pressable style={s.more} onPress={() => setOpen(true)}>
          <Text style={s.moreText}>
            {t('desc.showAll')}
            {imageCount ? (imageCount > 1 ? t('desc.images', { n: imageCount }) : t('desc.image')) : ''}
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      {blocks.map((b, i) =>
        b.kind === 'image' ? (
          <DescImage key={`${i}-${b.url}`} url={b.url} title={title} />
        ) : b.kind === 'heading' ? (
          <Text key={i} style={s.heading}>
            {b.text}
          </Text>
        ) : (
          <Text key={i} style={s.text} selectable>
            {b.text}
          </Text>
        ),
      )}
      <Pressable style={s.more} onPress={() => setOpen(false)}>
        <Text style={s.moreText}>{t('showLess')}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  text: { color: c.accent, fontSize: 14, lineHeight: 21 },
  heading: { color: c.text, fontSize: 15, fontWeight: '600', marginTop: 6 },
  image: { width: '100%', borderRadius: radius },
  more: { marginTop: 10, height: 40, borderRadius: radius, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center' },
  moreText: { color: c.text, fontSize: 14 },
});
