// Taste (D64): points for what the person actually listens to, turned into a "Based on your taste"
// list. Pure and tested; the store is in taste.ts. Everything comes from pages the person opened
// and from the player: nothing is ever fetched to learn a taste.

import { FINISH_FRACTION } from '../player/sleepMath';

/** One work the person opened or played. */
export interface WorkStats {
  url: string;
  title: string;
  thumb?: string;
  /** Tag slugs (decoded, lower case), voice actors not included. */
  tags: string[];
  /** Voice actors' tag slugs (decoded, lower case). */
  cvs: string[];
  /** The circle's key (see favourites), if known. */
  circle?: string;
  /** The site's "More Like This" works (work keys). */
  related: string[];
  /** Last time the item page was opened (0 = only ever played). */
  openedAt: number;
  /** Last time anything happened to it (open or listen). Points fade from here. */
  lastAt: number;
  /** Furthest point reached, seconds. */
  maxPos: number;
  duration?: number;
  /** Times finished (listened past 75 %). */
  finishes: number;
  /** Can count another finish (went back below half since the last one). */
  armed: boolean;
  /** Started playing at least once. */
  played: boolean;
}

/** A work known only from a "More Like This" box: enough to show it. */
export interface SeenWork {
  url: string;
  title: string;
  thumb?: string;
}

export interface TasteState {
  works: Record<string, WorkStats>;
  seen: Record<string, SeenWork>;
}

export interface TastePick {
  url: string;
  title: string;
  thumb?: string;
}

export interface Favs {
  tags: ReadonlySet<string>;
  cvs: ReadonlySet<string>;
  circles: ReadonlySet<string>;
}

export const WORKS_MAX = 600;
export const SEEN_MAX = 1500;
const LIST_MAX = 40;
const TEXT_MAX = 300;
const DAY = 86_400_000;
/** Points halve every 60 days. */
export const HALF_LIFE_MS = 60 * DAY;
/** Finished = listened past 75 % (shared with the Library label). */
export { FINISH_FRACTION };
/** Stopped within 2 minutes and not back for 3 days: "not for me". */
const SKIP_SEC = 120;
const SKIP_AFTER_MS = 3 * DAY;
/**
 * Opening a page alone (1 point) doesn't teach a taste: only listening, saving or finishing does
 * (more than a bare open), or a skip (negative). Otherwise a work you merely looked at would
 * recommend itself through its own tags.
 */
const teaches = (pts: number) => pts > 1 || pts < 0;
/** A trait needs this many works before it counts (one lucky listen can't skew everything). */
const MIN_EVIDENCE = 2;
/** A starred trait counts this much more than the strongest learned one. */
export const FAV_WEIGHT = 3;
export const TASTE_LIMIT = 30;
/** The playlist is shown once it has at least this many works. */
export const TASTE_MIN = 3;

/** One key per work, whatever form its address came in (www, trailing slash, query). */
export function workKey(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '')}/`;
  } catch {
    return url.trim().toLowerCase();
  }
}

const emptyWork = (url: string, title: string): WorkStats => ({
  url,
  title: title.slice(0, TEXT_MAX),
  tags: [],
  cvs: [],
  related: [],
  openedAt: 0,
  lastAt: 0,
  maxPos: 0,
  finishes: 0,
  armed: true,
  played: false,
});

/** Keep the last `max` entries in insertion order (newest written last). */
function keepLast<T>(rec: Record<string, T>, max: number): Record<string, T> {
  const keys = Object.keys(rec);
  return keys.length <= max ? rec : Object.fromEntries(keys.slice(keys.length - max).map((k) => [k, rec[k]]));
}

/** Keep the newest `max` entries by a time. */
function capBy<T>(rec: Record<string, T>, max: number, time: (v: T) => number): Record<string, T> {
  const keys = Object.keys(rec);
  if (keys.length <= max) return rec;
  const keep = keys.sort((a, b) => time(rec[b]) - time(rec[a])).slice(0, max);
  return Object.fromEntries(keep.map((k) => [k, rec[k]]));
}

export interface OpenedInfo {
  title: string;
  thumb?: string;
  tags: string[];
  cvs: string[];
  circle?: string;
  related: SeenWork[];
}

/** The person opened a work's page. */
export function noteOpened(state: TasteState, url: string, info: OpenedInfo, now: number): TasteState {
  const key = workKey(url);
  const prev = state.works[key] ?? emptyWork(url, info.title);
  const cvs = [...new Set(info.cvs)].slice(0, LIST_MAX);
  const cvSet = new Set(cvs);
  const related = info.related.filter((r) => workKey(r.url) !== key).slice(0, 10);
  const work: WorkStats = {
    ...prev,
    url,
    title: (info.title || prev.title).slice(0, TEXT_MAX),
    ...(info.thumb ?? prev.thumb ? { thumb: info.thumb ?? prev.thumb } : {}),
    tags: [...new Set(info.tags)].filter((t) => !cvSet.has(t)).slice(0, LIST_MAX),
    cvs,
    ...(info.circle ?? prev.circle ? { circle: info.circle ?? prev.circle } : {}),
    // Pages saved before this build have no "More Like This": keep what an earlier open gave.
    related: related.length ? related.map((r) => workKey(r.url)) : prev.related,
    openedAt: now,
    lastAt: now,
  };
  const seen = { ...state.seen };
  for (const r of related) {
    delete seen[workKey(r.url)];
    seen[workKey(r.url)] = { url: r.url, title: r.title.slice(0, TEXT_MAX), ...(r.thumb ? { thumb: r.thumb } : {}) };
  }
  return {
    works: capBy({ ...state.works, [key]: work }, WORKS_MAX, (w) => w.lastAt),
    seen: keepLast(seen, SEEN_MAX),
  };
}

/**
 * The player reports a position (every 15 s and on pause). Returns the same state object when
 * nothing that matters changed, so the caller can skip writing to storage.
 */
export function noteProgress(
  state: TasteState,
  url: string,
  pos: number,
  duration: number | undefined,
  now: number,
  fallback: { title: string; thumb?: string },
): TasteState {
  if (!Number.isFinite(pos) || pos < 0) return state;
  const key = workKey(url);
  const prev = state.works[key] ?? { ...emptyWork(url, fallback.title), ...(fallback.thumb ? { thumb: fallback.thumb } : {}) };
  const dur = duration && Number.isFinite(duration) && duration > 0 ? duration : prev.duration;
  let { finishes, armed } = prev;
  if (dur) {
    if (pos >= dur * FINISH_FRACTION && armed) {
      finishes += 1;
      armed = false;
    } else if (pos < dur * 0.5 && !armed) {
      armed = true;
    }
  }
  const maxPos = Math.max(prev.maxPos, Math.floor(pos));
  const changed =
    !state.works[key] ||
    finishes !== prev.finishes ||
    armed !== prev.armed ||
    maxPos - prev.maxPos >= 60 ||
    (dur && dur !== prev.duration) ||
    !prev.played ||
    now - prev.lastAt > DAY;
  if (!changed) return state;
  const work: WorkStats = { ...prev, maxPos, finishes, armed, played: true, lastAt: now, ...(dur ? { duration: Math.round(dur) } : {}) };
  return { ...state, works: capBy({ ...state.works, [key]: work }, WORKS_MAX, (w) => w.lastAt) };
}

export const isFinished = (w: WorkStats | undefined) => Boolean(w && w.finishes > 0);

/** Every finished work's key (for dimming). */
export function finishedKeys(state: TasteState): Set<string> {
  return new Set(Object.entries(state.works).filter(([, w]) => w.finishes > 0).map(([k]) => k));
}

const decay = (since: number) => Math.pow(0.5, Math.max(0, since) / HALF_LIFE_MS);

/** How much the person liked a work: the points table, faded by age. Negative = "not for me". */
export function workPoints(w: WorkStats, saved: boolean, now: number): number {
  const fade = decay(now - w.lastAt);
  if (w.played && w.finishes === 0 && w.maxPos < SKIP_SEC && now - w.lastAt > SKIP_AFTER_MS && !saved) return -2 * fade;
  let p = w.openedAt > 0 ? 1 : 0;
  if (w.maxPos >= 300) p += 2;
  if (w.duration && w.maxPos >= w.duration * 0.5) p += 3;
  if (w.finishes >= 1) p += 5;
  if (saved) p += 3;
  if (w.finishes >= 2) p += 4;
  return p * fade;
}

export interface Profile {
  tags: Map<string, number>;
  cvs: Map<string, number>;
  circles: Map<string, number>;
}

/** Scale to [-1, 1] by the largest size, so tags, voice actors and circles are comparable. */
function normalise(m: Map<string, number>): Map<string, number> {
  let top = 0;
  for (const v of m.values()) top = Math.max(top, Math.abs(v));
  if (top === 0) return new Map();
  return new Map([...m].map(([k, v]) => [k, v / top]));
}

/**
 * Trait scores, each kind on its own, from the works that teach something (see `teaches`). Tags are weighted by how rare they are among the works the
 * person opened (a tag on nearly everything, like binaural, tells nothing); voice actors and
 * circles are not, because a voice actor on most of what you play is exactly your taste. A trait
 * needs two works before it counts. Starred traits get FAV_WEIGHT on top.
 */
export function buildProfile(state: TasteState, savedKeys: ReadonlySet<string>, favs: Favs, now: number): Profile {
  const works = Object.entries(state.works);
  const n = works.length;
  const sums = { tags: new Map<string, number>(), cvs: new Map<string, number>(), circles: new Map<string, number>() };
  /** Works that teach something and carry the trait (the evidence). */
  const evidence = { tags: new Map<string, number>(), cvs: new Map<string, number>(), circles: new Map<string, number>() };
  /** Every opened work carrying the tag: how common it is (binaural is on nearly all of them). */
  const common = new Map<string, number>();
  for (const [key, w] of works) {
    w.tags.forEach((t) => common.set(t, (common.get(t) ?? 0) + 1));
    const pts = workPoints(w, savedKeys.has(key), now);
    if (!teaches(pts)) continue;
    const add = (kind: keyof typeof sums, trait: string) => {
      sums[kind].set(trait, (sums[kind].get(trait) ?? 0) + pts);
      evidence[kind].set(trait, (evidence[kind].get(trait) ?? 0) + 1);
    };
    w.tags.forEach((t) => add('tags', t));
    w.cvs.forEach((t) => add('cvs', t));
    if (w.circle) add('circles', w.circle);
  }
  const finish = (kind: keyof typeof sums, rarity: boolean, starred: ReadonlySet<string>) => {
    const raw = new Map<string, number>();
    for (const [trait, sum] of sums[kind]) {
      if ((evidence[kind].get(trait) ?? 0) < MIN_EVIDENCE) continue;
      raw.set(trait, rarity ? sum * Math.log((n + 1) / ((common.get(trait) ?? 0) + 1)) : sum);
    }
    const out = normalise(raw);
    for (const trait of starred) out.set(trait, (out.get(trait) ?? 0) + FAV_WEIGHT);
    return out;
  };
  return { tags: finish('tags', true, favs.tags), cvs: finish('cvs', false, favs.cvs), circles: finish('circles', false, favs.circles) };
}

/** How well a work fits the profile. Long tag lists are damped so they can't win on length alone. */
export function matchScore(w: TastePick & Partial<WorkStats>, p: Profile): number {
  const tags = w.tags ?? [];
  const tagSum = tags.reduce((s, t) => s + (p.tags.get(t) ?? 0), 0);
  const cvSum = (w.cvs ?? []).reduce((s, t) => s + (p.cvs.get(t) ?? 0), 0);
  const circle = w.circle ? p.circles.get(w.circle) ?? 0 : 0;
  return tagSum / Math.sqrt(Math.max(1, tags.length)) + 1.5 * cvSum + 1.2 * circle;
}

/**
 * "Based on your taste": works the person opened but hasn't finished, ranked by how they fit; and
 * works they never opened that the "More Like This" boxes of at least two liked works point to,
 * ranked by those votes. Each group is scaled to its own best, the second weighted a little lower
 * (it's less certain), then mixed. Finished and "not for me" works are left out.
 */
export function tastePicks(
  state: TasteState,
  savedKeys: ReadonlySet<string>,
  favs: Favs,
  now: number,
  limit = TASTE_LIMIT,
): TastePick[] {
  const profile = buildProfile(state, savedKeys, favs, now);
  const opened: { key: string; score: number }[] = [];
  const votes = new Map<string, { sum: number; voters: number }>();
  for (const [key, w] of Object.entries(state.works)) {
    const pts = workPoints(w, savedKeys.has(key), now);
    if (w.openedAt > 0 && w.finishes === 0 && pts >= 0) {
      const score = matchScore(w, profile);
      if (score > 0) opened.push({ key, score });
    }
    if (pts > 1) {
      for (const r of new Set(w.related)) {
        const v = votes.get(r) ?? { sum: 0, voters: 0 };
        votes.set(r, { sum: v.sum + pts, voters: v.voters + 1 });
      }
    }
  }
  const fresh: { key: string; score: number }[] = [];
  for (const [key, v] of votes) {
    const known = state.works[key];
    if (v.voters < 2 || !state.seen[key] || (known && (known.openedAt > 0 || known.finishes > 0))) continue;
    fresh.push({ key, score: v.sum });
  }
  const top = (xs: { score: number }[]) => xs.reduce((m, x) => Math.max(m, x.score), 0) || 1;
  const t1 = top(opened);
  const t2 = top(fresh);
  const ranked = [
    ...opened.map((x) => ({ key: x.key, score: x.score / t1, work: state.works[x.key] as TastePick })),
    ...fresh.map((x) => ({ key: x.key, score: (0.8 * x.score) / t2, work: state.seen[x.key] as TastePick })),
  ].sort((a, b) => b.score - a.score);
  const out: TastePick[] = [];
  const used = new Set<string>();
  for (const r of ranked) {
    if (used.has(r.key)) continue;
    used.add(r.key);
    out.push({ url: r.work.url, title: r.work.title, ...(r.work.thumb ? { thumb: r.work.thumb } : {}) });
    if (out.length >= limit) break;
  }
  return out;
}

const str = (v: unknown, max = TEXT_MAX) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, LIST_MAX) : []);

/** Whatever storage held, a clean state (a damaged entry is dropped, never crashes a screen). */
export function repairTaste(raw: unknown): TasteState {
  const out: TasteState = { works: {}, seen: {} };
  const r = (raw && typeof raw === 'object' ? raw : {}) as { works?: unknown; seen?: unknown };
  if (r.works && typeof r.works === 'object') {
    for (const [k, v] of Object.entries(r.works as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const w = v as Record<string, unknown>;
      const url = str(w.url, 2000);
      if (!url) continue;
      out.works[k] = {
        url,
        title: str(w.title),
        ...(str(w.thumb, 2000) ? { thumb: str(w.thumb, 2000) } : {}),
        tags: strList(w.tags),
        cvs: strList(w.cvs),
        ...(str(w.circle, 2000) ? { circle: str(w.circle, 2000) } : {}),
        related: strList(w.related).slice(0, 10),
        openedAt: num(w.openedAt),
        lastAt: num(w.lastAt),
        maxPos: num(w.maxPos),
        ...(num(w.duration) ? { duration: num(w.duration) } : {}),
        finishes: Math.floor(num(w.finishes)),
        armed: w.armed !== false,
        played: w.played === true,
      };
    }
  }
  if (r.seen && typeof r.seen === 'object') {
    for (const [k, v] of Object.entries(r.seen as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const s = v as Record<string, unknown>;
      const url = str(s.url, 2000);
      if (!url) continue;
      out.seen[k] = { url, title: str(s.title), ...(str(s.thumb, 2000) ? { thumb: str(s.thumb, 2000) } : {}) };
    }
  }
  return { works: capBy(out.works, WORKS_MAX, (w) => w.lastAt), seen: keepLast(out.seen, SEEN_MAX) };
}
