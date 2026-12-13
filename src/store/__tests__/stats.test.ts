import {
  DAYS_MAX,
  WORKS_MAX,
  addListen,
  dayKey,
  emptyStats,
  fmtDuration,
  lastDays,
  listenedBetween,
  noteFinished,
  noteMeta,
  repairStats,
  summary,
  topTraits,
  topWorks,
} from '../statsMath';

// Wednesday 2026-12-16, 10:00 local.
const T0 = new Date(2026, 11, 16, 10, 0, 0).getTime();
const DAY = 86_400_000;
const W = 'japaneseasmr.com/1/';
const fb = { url: 'https://japaneseasmr.com/1/', title: 'Work 1' };
const meta = {
  url: fb.url,
  title: 'Work 1',
  meta: { cvs: [{ key: 'cv-a', label: 'CV A' }], circle: { key: 'circle-x', label: 'Circle X' }, tags: [{ key: 'ear', label: 'Ear' }] },
};

describe('listenedBetween', () => {
  it('counts small forward steps only', () => {
    expect(listenedBetween(null, 10)).toBe(0);
    expect(listenedBetween(10, 11)).toBe(1);
    expect(listenedBetween(10, 10)).toBe(0); // paused
    expect(listenedBetween(10, 300)).toBe(0); // seek forward
    expect(listenedBetween(300, 10)).toBe(0); // seek back
    expect(listenedBetween(10, NaN)).toBe(0);
  });
});

describe('stats', () => {
  it('adds time to the day, the work and its names', () => {
    let s = noteMeta(emptyStats(), W, meta, T0);
    s = addListen(s, W, 90, T0, fb);
    s = addListen(s, W, 30, T0 + 1000, fb);
    expect(s.days[dayKey(T0)]).toBe(120);
    expect(s.works[W].sec).toBe(120);
    expect(topTraits(s, 'cv', 5)).toEqual([{ label: 'CV A', sec: 120 }]);
    expect(topTraits(s, 'circle', 5)).toEqual([{ label: 'Circle X', sec: 120 }]);
    expect(topTraits(s, 'tag', 5)).toEqual([{ label: 'Ear', sec: 120 }]);
    expect(topWorks(s, 5).map((w) => w.title)).toEqual(['Work 1']);
  });

  it('a work without a known page still counts time, just no names', () => {
    const s = addListen(emptyStats(), W, 120, T0, fb);
    expect(s.works[W].sec).toBe(120);
    expect(Object.keys(s.traits)).toHaveLength(0);
  });

  it('opening the page later keeps the time already counted', () => {
    let s = addListen(emptyStats(), W, 120, T0, fb);
    s = noteMeta(s, W, meta, T0 + 5000);
    expect(s.works[W].sec).toBe(120);
    expect(s.works[W].meta?.cvs[0].label).toBe('CV A');
  });

  it('ignores zero, negative and NaN time', () => {
    const e = emptyStats();
    expect(addListen(e, W, 0, T0, fb)).toBe(e);
    expect(addListen(e, W, -5, T0, fb)).toBe(e);
    expect(addListen(e, W, NaN, T0, fb)).toBe(e);
  });

  it('summary: today, this week (from Monday), this month, all time, finished', () => {
    let s = emptyStats();
    s = addListen(s, W, 600, T0, fb); // Wed
    s = addListen(s, W, 300, T0 - 2 * DAY, fb); // Mon, same week
    s = addListen(s, W, 200, T0 - 3 * DAY, fb); // Sun, last week, same month
    s = addListen(s, W, 100, new Date(2026, 10, 30, 10).getTime(), fb); // November
    s = noteFinished(s, T0);
    s = noteFinished(s, new Date(2026, 10, 30, 10).getTime());
    expect(summary(s, T0)).toEqual({ today: 600, week: 900, month: 1100, all: 1200, finishedMonth: 1, finishedAll: 2 });
  });

  it('lastDays: n days ending today, oldest first, zeros filled', () => {
    const s = addListen(emptyStats(), W, 60, T0 - DAY, fb);
    const d = lastDays(s, 7, T0);
    expect(d).toHaveLength(7);
    expect(d[6]).toEqual({ day: dayKey(T0), sec: 0 });
    expect(d[5]).toEqual({ day: dayKey(T0 - DAY), sec: 60 });
  });

  it('keeps only the most recent days', () => {
    let s = emptyStats();
    for (let i = 0; i < DAYS_MAX + 5; i++) s = addListen(s, W, 1, T0 - i * DAY, fb);
    expect(Object.keys(s.days)).toHaveLength(DAYS_MAX);
    expect(s.days[dayKey(T0)]).toBe(1);
  });

  it('browsing many pages never pushes out works with listening time', () => {
    let s = addListen(emptyStats(), W, 600, T0, fb);
    for (let i = 0; i < WORKS_MAX + 20; i++) {
      s = noteMeta(s, `japaneseasmr.com/x${i}/`, { ...meta, url: `https://japaneseasmr.com/x${i}/` }, T0 + 1000 + i);
    }
    expect(Object.keys(s.works)).toHaveLength(WORKS_MAX);
    expect(s.works[W].sec).toBe(600);
  });

  it('top lists skip anything under a minute', () => {
    let s = noteMeta(emptyStats(), W, meta, T0);
    s = addListen(s, W, 30, T0, fb);
    expect(topWorks(s, 5)).toHaveLength(0);
    expect(topTraits(s, 'cv', 5)).toHaveLength(0);
  });

  it('repairs damaged storage', () => {
    const r = repairStats({
      days: { '2026-12-16': 60, bad: 5, '2026-12-15': -1 },
      works: { [W]: { url: fb.url, title: 'x', sec: 60, lastAt: 1, meta: { cvs: [{ key: 'a', label: 'A' }, 3], tags: 'no' } }, y: { sec: 1 } },
      traits: { 'cv:a': { label: 'A', sec: 60 }, 'zzz:b': { label: 'B', sec: 1 } },
      finished: 'nope',
    });
    expect(r.days).toEqual({ '2026-12-16': 60 });
    expect(Object.keys(r.works)).toEqual([W]);
    expect(r.works[W].meta).toEqual({ cvs: [{ key: 'a', label: 'A' }], tags: [] });
    expect(Object.keys(r.traits)).toEqual(['cv:a']);
    expect(r.finished).toEqual({});
    expect(repairStats(null)).toEqual(emptyStats());
  });

  it('formats durations', () => {
    expect(fmtDuration(59, 'en')).toBe('0 min');
    expect(fmtDuration(3 * 3600 + 12 * 60, 'en')).toBe('3 h 12 min');
    expect(fmtDuration(3600, 'ja')).toBe('1時間');
    expect(fmtDuration(45 * 60, 'ja')).toBe('45分');
  });
});
