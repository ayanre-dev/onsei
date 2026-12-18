// Repairs whatever storage held for the library, so one damaged record can't crash every screen
// that lists works. Pure and tested.

import type { Chapter, Item } from '../types';

const text = (v: unknown): v is string => typeof v === 'string' && v !== '';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function repairChapters(raw: unknown): Chapter[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = (raw as Partial<Chapter>[])
    .filter((ch) => ch != null && typeof ch === 'object' && num(ch.start))
    .map((ch) => ({ title: typeof ch.title === 'string' ? ch.title : '', start: ch.start as number }));
  return list.length ? list : undefined;
}

/** Works with an id and an address, once each; unusable fields are dropped, the rest is kept. */
export function repairItems(raw: unknown): Item[] {
  if (!Array.isArray(raw)) return [];
  const out = new Map<string, Item>();
  for (const it of raw as Partial<Item>[]) {
    if (!it || typeof it !== 'object' || !text(it.id) || !text(it.url) || out.has(it.id)) continue;
    const item: Item = { ...it, id: it.id, url: it.url, title: text(it.title) ? it.title : it.url, addedAt: num(it.addedAt) ? it.addedAt : 0 };
    for (const k of ['mediaUrl', 'artist', 'thumb'] as const) if (k in item && !text(item[k])) delete item[k];
    for (const k of ['duration', 'totalLength', 'expiresAt'] as const) if (k in item && !num(item[k])) delete item[k];
    if ('chapters' in item) {
      const chapters = repairChapters(item.chapters);
      if (chapters) item.chapters = chapters;
      else delete item.chapters;
    }
    out.set(item.id, item);
  }
  return [...out.values()];
}

export function repairPositions(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter((e): e is [string, number] => num(e[1]) && e[1] >= 0));
}
