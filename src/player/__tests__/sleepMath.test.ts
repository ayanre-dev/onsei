import { chapterEnd, fadeVolume, fmtCountdown, listenProgress } from '../sleepMath';
import { setLang } from '../../i18n';

// Labels are checked in English; Japanese has its own test in i18n.test.ts.
beforeAll(() => setLang('en'));
afterAll(() => setLang('ja'));

const chapters = [
  { title: 'One', start: 0 },
  { title: 'Two', start: 456 },
  { title: 'Three', start: 1308 },
];

describe('chapterEnd', () => {
  it('is the next chapter start', () => {
    expect(chapterEnd(chapters, 0, 2000)).toBe(456);
    expect(chapterEnd(chapters, 500, 2000)).toBe(1308);
  });
  it('is the track end in the last chapter, or without chapters', () => {
    expect(chapterEnd(chapters, 1400, 2000)).toBe(2000);
    expect(chapterEnd([{ title: 'Full track', start: 0 }], 10, 3600)).toBe(3600);
  });
  it('does not stop instantly when sitting exactly on a boundary', () => {
    expect(chapterEnd(chapters, 456, 2000)).toBe(1308);
    expect(chapterEnd(chapters, 455.8, 2000)).toBe(1308);
  });
  it('is unknown while the duration is unknown and no later chapter exists', () => {
    expect(chapterEnd([], 10, 0)).toBeNull();
  });
  it('works with unsorted chapters', () => {
    expect(chapterEnd([...chapters].reverse(), 10, 2000)).toBe(456);
  });
});

describe('fadeVolume', () => {
  it('is full volume until the fade starts', () => {
    expect(fadeVolume(120, 30)).toBe(1);
    expect(fadeVolume(30, 30)).toBe(1);
  });
  it('fades down to zero, gently at the end', () => {
    expect(fadeVolume(15, 30)).toBe(0.25);
    expect(fadeVolume(3, 30)).toBe(0.01);
    expect(fadeVolume(0, 30)).toBe(0);
    expect(fadeVolume(-5, 30)).toBe(0);
  });
  it('never returns NaN', () => expect(fadeVolume(NaN, 30)).toBe(1));
});

describe('fmtCountdown', () => {
  it('formats minutes and hours', () => {
    expect(fmtCountdown(59.2)).toBe('1:00');
    expect(fmtCountdown(23 * 60 + 14)).toBe('23:14');
    expect(fmtCountdown(3900)).toBe('1:05:00');
    expect(fmtCountdown(-3)).toBe('0:00');
  });
});

describe('listenProgress (Library bar)', () => {
  it('not started → no bar, no label', () => expect(listenProgress(undefined, 3600)).toEqual({ fraction: 0, label: null }));
  it('halfway → half a bar and time left', () => expect(listenProgress(1800, 3600)).toEqual({ fraction: 0.5, label: '30:00 left' }));
  it('near the end → finished', () => expect(listenProgress(3590, 3600)).toEqual({ fraction: 1, label: 'Finished' }));
  it('past 75 % → finished, bar and time left still shown', () =>
    expect(listenProgress(2880, 3600)).toEqual({ fraction: 0.8, label: 'Finished · 12:00 left' }));
  it('just under 75 % → not finished', () => expect(listenProgress(2600, 3600).label).toBe('16:40 left'));
  it('length unknown yet → position only, no bar', () => expect(listenProgress(90, undefined)).toEqual({ fraction: 0, label: '1:30 in' }));
  it('with tracks → which track the saved position is in', () => {
    const starts = chapters.map((c) => c.start);
    expect(listenProgress(500, 3600, starts).label).toBe('Track 2/3 · 51:40 left');
    expect(listenProgress(1308, 3600, starts).label).toBe('Track 3/3 · 38:12 left');
    expect(listenProgress(undefined, 3600, starts).label).toBe('3 tracks');
    expect(listenProgress(3590, 3600, starts).label).toBe('Finished');
    expect(listenProgress(500, 3600, [0]).label).toBe('51:40 left');
  });
});
