import { setLang, type Lang } from '../i18n';
import { DEFAULT_POLICY } from '../net/defaults';
import { createStore } from './createStore';

export const settings = createStore('onsei:settings', {
  /** Off by default (spec). */
  allowCellular: false,
  /** Can be lowered (min 20), never raised above 200. */
  dailyBudget: DEFAULT_POLICY.dailyBudget,
  /** Thumbnail censor, 0–100 %. 100 = no image at all (not even downloaded). Default hidden. */
  thumbCensor: 100,
  /** App language. Japanese by default (user's choice, 2026-12-10). */
  language: 'ja' as Lang,
  /** Tags on the item screen (circle and CV always show). Tags are still learned for search. */
  showTags: true,
  /** Browse and lists show finished works dimmer (D64). */
  dimFinished: true,
});

// The i18n module keeps its own copy so pure helpers can use t() without the store.
settings.subscribe(() => setLang(settings.get().language === 'en' ? 'en' : 'ja'));
