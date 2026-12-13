// Light taps on key actions (D72): long-presses, save / favourite, swipe-skip, play / pause.
// Never throws: a phone without haptics (or a test) just does nothing.

import * as Haptics from 'expo-haptics';

/** A light tap: a button that did something. */
export function tap(): void {
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {
    // no haptics here
  }
}

/** A firmer tap: a long-press took effect, or a swipe skipped a track. */
export function press(): void {
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  } catch {
    // no haptics here
  }
}
