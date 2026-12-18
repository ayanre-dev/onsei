// The soft light grey at the top of every screen (D77), so the app isn't plain black. One small
// bundled image (scripts/make_glow.py) behind the screen's content; it starts in the header's
// colour and fades into the background. It never moves and catches no touches.

import type { ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { c } from '../theme';

const HEIGHT = 520;

export function GlowScreen({ children }: { children: ReactNode }) {
  return (
    <View style={s.screen}>
      <View style={s.glow} pointerEvents="none">
        <Image source={require('../../assets/glow.png')} style={s.image} resizeMode="stretch" fadeDuration={0} />
      </View>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  glow: { position: 'absolute', left: 0, right: 0, top: 0, height: HEIGHT },
  image: { width: '100%', height: HEIGHT },
});
