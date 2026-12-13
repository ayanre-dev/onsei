// Listening stats (D70): time actually spent listening, counted from the player's own position
// moving forward (paused, loading and seeks don't count). Pure and tested; the store is in
// stats.ts. Everything stays on the phone; nothing is ever fetched for it.

export interface Named {
  key: string;
  label: string;
}

/** What a work is, learned when its item page is opened (labels for the top lists). */
export interface WorkMeta {
  cvs: Named[];
  circle?: Named;
  tags: Named[];
}

export interface WorkTime {
  url: string;
  title: string;
  thumb?: string;
  /** Seconds listened, all time. */
  sec: number;
  lastAt: number;
  meta?: WorkMeta;
}

export interface Totals {
  label: string;
  sec: number;
}

export interface StatsState {
  /** Local day 'YYYY-MM-DD' → seconds listened that day. */
  days: Record<string, number>;
  /** Work key → time and what it is. */
  works: Record<string, WorkTime>;
  /** 'cv:key' / 'circle:key' / 'tag:key' → label and seconds. */
  traits: Record<string, Totals>;
  /** Local day → works finished (past 75 %) that day. */
  finished: Record<string, number>;
  /**
   * Listening from before stats existed (D74): estimated from how far each work got, with no
   * dates, so it counts in "all time" and the top lists but never in a day, week or month.
   */
  earlier: { sec: number; finished: number };
  /** The estimate above has been made (once). */
  backfilled: boolean;
}

export const emptyStats = (): StatsState => ({ days: {}, works: {}, traits: {}, finished: {}, earlier: { sec: 0, finished: 0 }, backfilled: false });

/** One work known from before stats existed. */
export interface OldWork {
  key: string;
  url: string;
  title: string;
  thumb?: string;
  /** Furthest point reached / saved position, seconds (already capped at the length). */
  reached: number;
  /** Times finished before (taste's count). */
  finishes: number;
  /** Names when the work's own page is known (else taken from the stats entry, if any). */
  meta?: WorkMeta;
}

/**
 * Once: add old works with their estimated listening time (how far they got, minus what stats
 * already measured for them, so nothing is counted twice). Their names count toward the top lists.
 * `measuredFinishes` is how many finishes stats already counted by day (also not counted twice).
 */
export function backfillOld(state: StatsState, old: OldWork[], now: number): StatsState {
  if (state.backfilled) return state;
  let s: StatsState = state;
  let earlierSec = 0;
  let tasteFinishes = 0;
  for (const w of old) {
    tasteFinishes += Math.max(0, Math.floor(w.finishes) || 0);
    const info = { url: w.url, title: w.title, ...(w.thumb ? { thumb: w.thumb } : {}) };
    if (w.meta && !s.works[w.key]?.meta) s = noteMeta(s, w.key, { ...info, meta: w.meta }, now);
    const est = Math.floor(Math.max(0, (Number.isFinite(w.reached) ? w.reached : 0) - (s.works[w.key]?.sec ?? 0)));
    if (est < 1) continue;
    s = addListen(s, w.key, est, s.works[w.key]?.lastAt ?? now, info);
    earlierSec += est;
  }
  const measuredFinishes = Object.values(state.finished).reduce((a, b) => a + b, 0);
  return {
    ...s,
    // Estimates never land on a date: day totals stay exactly as measured.
    days: state.days,
    earlier: { sec: state.earlier.sec + earlierSec, finished: state.earlier.finished + Math.max(0, tasteFinishes - measuredFinishes) },
    backfilled: true,
  };
}

export const DAYS_MAX = 800;
export const WORKS_MAX = 600;
export const TRAITS_MAX = 2000;
const TEXT_MAX = 200;
const NAMES_MAX = 20;
/** A forward step bigger than this between two position reports is a seek, not listening. */
export const MAX_STEP_SEC = 5;

/**
 * Which works stay when over the cap: any work with listening time outranks one only opened
 * (browsing hundreds of pages must never push out time already counted), then the most recent.
 */
const workRank = (w: WorkTime) => (w.sec > 0 ? 1e15 : 0) + w.lastAt;

const pad2 = (n: number) => String(n).padStart(2, '0');
/** Local calendar day of a timestamp. */
export const dayKey = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

/** Seconds of listening between two position reports (0 for a seek, a pause or going back). */
export function listenedBetween(prev: number | null, next: number): number {
  if (prev == null || !Number.isFinite(prev) || !Number.isFinite(next)) return 0;
  const step = next - prev;
  return step > 0 && step <= MAX_STEP_SEC ? step : 0;
}

/** Keep the `max` entries with the biggest `rank` (cheap when under the cap). */
function capBy<T>(rec: Record<string, T>, max: number, rank: (v: T) => number): Record<string, T> {
  const keys = Object.keys(rec);
  if (keys.length <= max) return rec;
  const keep = keys.sort((a, b) => rank(rec[b]) - rank(rec[a])).slice(0, max);
  const out: Record<string, T> = {};
  for (const k of keep) out[k] = rec[k];
  return out;
}

const cleanNames = (list: Named[] | undefined) =>
  (list ?? [])
    .filter((n) => n && typeof n.key === 'string' && n.key && typeof n.label === 'string')
    .slice(0, NAMES_MAX)
    .map((n) => ({ key: n.key.slice(0, TEXT_MAX), label: (n.label.trim() || n.key).slice(0, TEXT_MAX) }));

/** An item page was opened: remember its title, cover and names. Time already counted stays. */
export function noteMeta(state: StatsState, key: string, info: { url: string; title: string; thumb?: string; meta: WorkMeta }, now: number): StatsState {
  const prev = state.works[key];
  const meta: WorkMeta = {
    cvs: cleanNames(info.meta.cvs),
    tags: cleanNames(info.meta.tags),
    ...(info.meta.circle ? { circle: cleanNames([info.meta.circle])[0] } : {}),
  };
  if (!meta.circle) delete meta.circle;
  const work: WorkTime = {
    url: info.url,
    title: (info.title || prev?.title || '').slice(0, TEXT_MAX),
    sec: prev?.sec ?? 0,
    lastAt: prev?.lastAt ?? now,
    meta,
    ...(info.thumb ? { thumb: info.thumb } : prev?.thumb ? { thumb: prev.thumb } : {}),
  };
  return { ...state, works: capBy({ ...state.works, [key]: work }, WORKS_MAX, workRank) };
}

/** Add listening time to a day, a work and everything the work is known to be. */
export function addListen(
  state: StatsState,
  key: string,
  sec: number,
  now: number,
  fallback: { url: string; title: string; thumb?: string },
): StatsState {
  if (!(sec > 0) || !Number.isFinite(sec)) return state;
  const day = dayKey(now);
  const prev = state.works[key];
  const work: WorkTime = prev
    ? { ...prev, sec: prev.sec + sec, lastAt: now, ...(prev.thumb || !fallback.thumb ? {} : { thumb: fallback.thumb }) }
    : { url: fallback.url, title: fallback.title.slice(0, TEXT_MAX), sec, lastAt: now, ...(fallback.thumb ? { thumb: fallback.thumb } : {}) };
  const traits = { ...state.traits };
  const meta = work.meta;
  if (meta) {
    const bump = (id: string, label: string) => {
      traits[id] = { label, sec: (traits[id]?.sec ?? 0) + sec };
    };
    for (const n of meta.cvs) bump(`cv:${n.key}`, n.label);
    if (meta.circle) bump(`circle:${meta.circle.key}`, meta.circle.label);
    for (const n of meta.tags) bump(`tag:${n.key}`, n.label);
  }
  return {
    ...state,
    days: keepRecentDays({ ...state.days, [day]: (state.days[day] ?? 0) + sec }),
    works: capBy({ ...state.works, [key]: work }, WORKS_MAX, workRank),
    traits: capBy(traits, TRAITS_MAX, (t) => t.sec),
  };
}

/** Days are dropped oldest first (keys sort by date). */
function keepRecentDays(days: Record<string, number>): Record<string, number> {
  const keys = Object.keys(days);
  if (keys.length <= DAYS_MAX) return days;
  const out: Record<string, number> = {};
  for (const k of keys.sort().slice(-DAYS_MAX)) out[k] = days[k];
  return out;
}

/** A work was finished (the taste store decides when: past 75 %, once per listen-through). */
export function noteFinished(state: StatsState, now: number): StatsState {
  const day = dayKey(now);
  return { ...state, finished: keepRecentDays({ ...state.finished, [day]: (state.finished[day] ?? 0) + 1 }) };
}

// ---- Reading ----

/** Seconds per day for the last `n` days, oldest first, ending today. */
export function lastDays(state: StatsState, n: number, now: number): { day: string; sec: number }[] {
  const out: { day: string; sec: number }[] = [];
  const d = new Date(now);
  d.setHours(12, 0, 0, 0); // noon: safe across daylight-saving changes
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(d);
    x.setDate(d.getDate() - i);
    const k = dayKey(x.getTime());
    out.push({ day: k, sec: state.days[k] ?? 0 });
  }
  return out;
}

const sumWhere = (rec: Record<string, number>, keep: (day: string) => boolean) =>
  Object.entries(rec).reduce((a, [k, v]) => (keep(k) ? a + v : a), 0);

/** Monday of the week of `now`, as a day key. */
function weekStart(now: number): string {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(d.getTime());
}

export interface Summary {
  today: number;
  week: number;
  month: number;
  all: number;
  finishedMonth: number;
  finishedAll: number;
}

export function summary(state: StatsState, now: number): Summary {
  const today = dayKey(now);
  const month = today.slice(0, 7);
  const week = weekStart(now);
  return {
    today: state.days[today] ?? 0,
    week: sumWhere(state.days, (k) => k >= week && k <= today),
    month: sumWhere(state.days, (k) => k.startsWith(month)),
    all: sumWhere(state.days, () => true) + state.earlier.sec,
    finishedMonth: sumWhere(state.finished, (k) => k.startsWith(month)),
    finishedAll: sumWhere(state.finished, () => true) + state.earlier.finished,
  };
}

/** The `n` voice actors / circles / tags listened to longest (at least a minute). */
export function topTraits(state: StatsState, kind: 'cv' | 'circle' | 'tag', n: number): Totals[] {
  const prefix = `${kind}:`;
  return Object.entries(state.traits)
    .filter(([k, v]) => k.startsWith(prefix) && v.sec >= 60)
    .map(([, v]) => v)
    .sort((a, b) => b.sec - a.sec)
    .slice(0, n);
}

/** The `n` works listened to longest (at least a minute). */
export function topWorks(state: StatsState, n: number): WorkTime[] {
  return Object.values(state.works)
    .filter((w) => w.sec >= 60)
    .sort((a, b) => b.sec - a.sec)
    .slice(0, n);
}

/** "3時間12分" / "3 h 12 min" style, from seconds (whole minutes). */
export function fmtDuration(sec: number, lang: 'ja' | 'en'): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const h = Math.floor(m / 60);
  const mm = m % 60;
  if (lang === 'ja') return h ? `${h}時間${mm ? `${mm}分` : ''}` : `${mm}分`;
  return h ? `${h} h${mm ? ` ${mm} min` : ''}` : `${mm} min`;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : null);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function repairNamed(v: unknown): Named[] {
  if (!Array.isArray(v)) return [];
  return cleanNames(v.filter((n): n is Named => isObj(n) && str(n.key) !== null && str(n.label) !== null) as Named[]);
}

/** Whatever storage held, a clean state (bad entries dropped, caps applied). */
export function repairStats(raw: unknown): StatsState {
  const out = emptyStats();
  if (!isObj(raw)) return out;
  const dayRec = (v: unknown) => {
    const r: Record<string, number> = {};
    if (isObj(v)) for (const [k, x] of Object.entries(v)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && num(x) !== null) r[k] = x as number;
    return keepRecentDays(r);
  };
  out.days = dayRec(raw.days);
  out.finished = dayRec(raw.finished);
  if (isObj(raw.works)) {
    for (const [k, w] of Object.entries(raw.works)) {
      if (!isObj(w) || str(w.url) === null || num(w.sec) === null) continue;
      const meta = isObj(w.meta)
        ? {
            cvs: repairNamed(w.meta.cvs),
            tags: repairNamed(w.meta.tags),
            ...(repairNamed(w.meta.circle ? [w.meta.circle] : [])[0] ? { circle: repairNamed([w.meta.circle])[0] } : {}),
          }
        : undefined;
      out.works[k] = {
        url: w.url as string,
        title: (str(w.title) ?? '').slice(0, TEXT_MAX),
        sec: w.sec as number,
        lastAt: num(w.lastAt) ?? 0,
        ...(str(w.thumb) ? { thumb: w.thumb as string } : {}),
        ...(meta ? { meta } : {}),
      };
    }
    out.works = capBy(out.works, WORKS_MAX, workRank);
  }
  if (isObj(raw.traits)) {
    for (const [k, v] of Object.entries(raw.traits)) {
      if (!/^(cv|circle|tag):/.test(k) || !isObj(v) || num(v.sec) === null) continue;
      out.traits[k] = { label: (str(v.label) ?? k.replace(/^\w+:/, '')).slice(0, TEXT_MAX), sec: v.sec as number };
    }
    out.traits = capBy(out.traits, TRAITS_MAX, (t) => t.sec);
  }
  if (isObj(raw.earlier)) out.earlier = { sec: num(raw.earlier.sec) ?? 0, finished: num(raw.earlier.finished) ?? 0 };
  out.backfilled = raw.backfilled === true;
  return out;
}
