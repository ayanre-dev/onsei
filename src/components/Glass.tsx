// The bars' material (D79): Apple's Liquid Glass on iOS 26, a solid dark bar with the thin outline
// on older phones. Fills its parent and takes no touches. Never fade it (or a parent) with
// opacity: iOS drops the glass effect then.

import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { StyleSheet, View } from 'react-native';
import { c, outline } from '../theme';

const HAS_GLASS = (() => {
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
})();

export function Glass({ radius }: { radius: number }) {
  const shape = [StyleSheet.absoluteFill, { borderRadius: radius }];
  if (HAS_GLASS) return <GlassView style={shape} glassEffectStyle="regular" colorScheme="dark" pointerEvents="none" />;
  return <View style={[shape, outline, { backgroundColor: c.bar }]} pointerEvents="none" />;
}
