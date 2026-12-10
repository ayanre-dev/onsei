import { allTexts, getLang, setLang, t } from '../../i18n';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('app text (English / Japanese)', () => {
  afterEach(() => setLang('ja'));

  it('Japanese is the default', () => {
    expect(getLang()).toBe('ja');
    expect(t('tab.browse')).toBe('探す');
  });

  it('every entry has both languages, non-empty, with the same {placeholders}', () => {
    for (const [key, [en, ja]] of Object.entries(allTexts)) {
      expect({ key, en: en.trim().length > 0 }).toEqual({ key, en: true });
      expect({ key, ja: ja.trim().length > 0 }).toEqual({ key, ja: true });
      expect({ key, vars: placeholders(ja) }).toEqual({ key, vars: placeholders(en) });
    }
  });

  it('fills values and switches language', () => {
    expect(t('err.http', { status: 503 })).toBe('リクエストに失敗しました（503）。');
    setLang('en');
    expect(t('err.http', { status: 503 })).toBe('Request failed (503).');
    expect(t('prog.left', { time: '1:05' })).toBe('1:05 left');
  });
});
