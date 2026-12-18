// A card or button gives a little under the finger (D79).

import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

export function usePressScale(to = 0.96) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return {
    style,
    touch: {
      onPressIn: () => scale.set(withTiming(to, { duration: 90 })),
      onPressOut: () => scale.set(withTiming(1, { duration: 180 })),
    },
  };
}
