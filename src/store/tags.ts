// Tags the app has seen on item pages (slug → label), so the search bar can suggest them, and
// the tags currently stacked for a search. Learned only from pages the person opened: no
// request is ever made to collect tags.

import type { CatalogLink } from '../adapters/types';
import { catalogAdapter } from '../site';
import { createStore } from './createStore';

/** Enough for every tag a person will meet; oldest-learned dropped first. */
const MAX_KNOWN = 3000;
/** Tags in one search (D63). More almost always finds nothing and only makes the address long. */
export const MAX_PICKED = 5;

export interface Tag {
  slug: string;
  label: string;
}

export const tags = createStore('onsei:tags', {
  /** slug → label, insertion order = learned order. */
  known: {} as Record<string, string>,
  /** Stacked for the next search, in the order added. */
  picked: [] as Tag[],
});

const slugOf = (url: string) => catalogAdapter?.catalog.tagSlug?.(url);

export const canStackTags = () => Boolean(catalogAdapter?.catalog.tagsUrl && catalogAdapter.catalog.tagSlug);

/** Remember an item's tags (called after an item page is parsed). */
export function rememberTags(links: CatalogLink[] | undefined) {
  if (!links?.length || !canStackTags()) return;
  const known = tags.get().known;
  const fresh = links.flatMap((l) => {
    const slug = slugOf(l.url);
    return slug && known[slug] !== l.label ? [[slug, l.label] as const] : [];
  });
  if (!fresh.length) return;
  const next = { ...known };
  for (const [slug, label] of fresh) next[slug] = label;
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_KNOWN))) delete next[k];
  tags.set({ known: next });
}

/** Known tags whose label or slug contains the text, best matches first. */
export function suggestTags(text: string, limit = 6): Tag[] {
  const q = text.trim().toLowerCase();
  if (!q) return [];
  const picked = new Set(tags.get().picked.map((t) => t.slug));
  const out: { tag: Tag; rank: number }[] = [];
  for (const [slug, label] of Object.entries(tags.get().known)) {
    if (picked.has(slug)) continue;
    const l = label.toLowerCase();
    let plain = slug;
    try {
      plain = decodeURIComponent(slug);
    } catch {
      // keep the encoded slug
    }
    const rank = l.startsWith(q) ? 0 : l.includes(` ${q}`) ? 1 : l.includes(q) || plain.includes(q) ? 2 : -1;
    if (rank >= 0) out.push({ tag: { slug, label }, rank });
  }
  return out
    .sort((a, b) => a.rank - b.rank || a.tag.label.length - b.tag.label.length)
    .slice(0, limit)
    .map((o) => o.tag);
}

export type PickResult = 'added' | 'already' | 'full' | 'notTag';

/** Stack a tag for the next search (at most MAX_PICKED). Nothing is loaded until Search. */
export function pickTag(t: Tag): PickResult {
  const picked = tags.get().picked;
  if (picked.some((p) => p.slug === t.slug)) return 'already';
  if (picked.length >= MAX_PICKED) return 'full';
  tags.set((s) => ({ picked: [...s.picked, t] }));
  return 'added';
}

/** Pick a tag from a tag link (item page, favourite chip). */
export function pickTagLink(link: CatalogLink): PickResult {
  const slug = slugOf(link.url);
  if (!slug) return 'notTag';
  return pickTag({ slug, label: link.label });
}

export const isPicked = (picked: readonly Tag[], url: string) => {
  const slug = slugOf(url);
  return slug != null && picked.some((p) => p.slug === slug);
};

export const unpickTag = (slug: string) => tags.set((s) => ({ picked: s.picked.filter((p) => p.slug !== slug) }));
export const clearPicked = () => tags.set({ picked: [] });

/** The listing for the stacked tags (+ optional text), or undefined with no tags picked. */
export function stackedUrl(query: string): string | undefined {
  const picked = tags.get().picked;
  const build = catalogAdapter?.catalog.tagsUrl;
  if (!picked.length || !build) return undefined;
  return build(picked.slice(0, MAX_PICKED).map((p) => p.slug), query);
}
