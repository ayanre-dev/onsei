import { DEFAULT_POLICY } from '../net/defaults';
import { createStore } from './createStore';

export const settings = createStore('onsei:settings', {
  /** Off by default (spec). */
  allowCellular: false,
  /** Can be lowered (min 20), never raised above 200. */
  dailyBudget: DEFAULT_POLICY.dailyBudget,
  /** Thumbnail censor, 0–100 %. 100 = no image at all (not even downloaded). Default hidden. */
  thumbCensor: 100,
});
