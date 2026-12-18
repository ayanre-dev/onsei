// Where the floating bars sit (tab bar, mini player) and the room lists leave under them.

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlayer } from '../player/state';

export const TAB_BAR_HEIGHT = 58;
export const MINI_HEIGHT = 60;
export const BAR_SIDE = 12;
const GAP = 8;

/** Space under the lowest bar: close to the home indicator, never against the edge. */
export const edgeGap = (insetBottom: number) => Math.max(10, insetBottom - 10);

/** Distance from the bottom of the screen to the bottom of the mini player. */
export const miniBottom = (insetBottom: number, inTabs: boolean) => edgeGap(insetBottom) + (inTabs ? TAB_BAR_HEIGHT + GAP : 0);

/** Bottom padding for a scrolling screen, so its end is never under the bars. */
export function useBottomSpace(inTabs: boolean): number {
  const insets = useSafeAreaInsets();
  const hasTrack = usePlayer((s) => s.itemId != null);
  return miniBottom(insets.bottom, inTabs) + (hasTrack ? MINI_HEIGHT + GAP : 0) + 24;
}
