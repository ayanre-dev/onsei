import { parseError } from '../../errors';
import type { Chapter } from '../../types';
import type {
  CatalogComment,
  CatalogComments,
  CatalogItem,
  CatalogLink,
  CatalogListing,
  CatalogListingItem,
  CatalogMenuEntry,
  DescriptionBlock,
  SortOption,
} from '../types';
import { sortOptionsFrom } from './sort';

interface HtmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: HtmlNode[];
  text: string;
}

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

/** U+2028 LINE SEPARATOR: marks a <br> inside text. */
const LINE_BREAK = '\u2028';

const SITE_HOSTS =new Set(['japaneseasmr.com', 'www.japaneseasmr.com']);

function decodeEntities(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (entity, code: string) => {
    if (code[0] === '#') {
      const number = code[1].toLowerCase() === 'x'
        ? Number.parseInt(code.slice(2), 16)
        : Number.parseInt(code.slice(1), 10);
      return Number.isFinite(number) ? String.fromCodePoint(number) : entity;
    }
    const named: Record<string, string> = {
      amp: '&',
      apos: "'",
      gt: '>',
      lt: '<',
      nbsp: ' ',
      quot: '"',
    };
    return named[code.toLowerCase()] ?? entity;
  });
}

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let match = pattern.exec(source);
  while (match) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[name] = decodeEntities(value);
    match = pattern.exec(source);
  }
  return attrs;
}

function parseHtml(html: string): HtmlNode {
  const root: HtmlNode = { tag: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  let cursor = 0;

  while (cursor < html.length) {
    if (html.startsWith('<!--', cursor)) {
      const end = html.indexOf('-->', cursor + 4);
      cursor = end < 0 ? html.length : end + 3;
      continue;
    }

    const opening = /^<([a-z][\w:-]*)\b([^>]*)>/i.exec(html.slice(cursor));
    if (opening) {
      const tag = opening[1].toLowerCase();
      const node: HtmlNode = {
        tag,
        attrs: parseAttributes(opening[2]),
        children: [],
        text: '',
      };
      stack[stack.length - 1].children.push(node);
      cursor += opening[0].length;

      if (tag === 'script' || tag === 'style') {
        const closing = new RegExp(`<\\/${tag}\\s*>`, 'ig');
        closing.lastIndex = cursor;
        const end = closing.exec(html);
        cursor = end ? closing.lastIndex : html.length;
      } else if (tag === 'br') {
        // Kept in text order (children lose their position relative to text). \s matches it,
        // so textContent() still turns it into a space; blockText() turns it into a newline.
        stack[stack.length - 1].text += LINE_BREAK;
      } else if (!VOID_TAGS.has(tag) && !/\/\s*>$/.test(opening[0])) {
        stack.push(node);
      }
      continue;
    }

    const closing = /^<\/([a-z][\w:-]*)\s*>/i.exec(html.slice(cursor));
    if (closing) {
      const tag = closing[1].toLowerCase();
      for (let index = stack.length - 1; index > 0; index -= 1) {
        if (stack[index].tag === tag) {
          stack.length = index;
          break;
        }
      }
      cursor += closing[0].length;
      continue;
    }

    if (html[cursor] === '<') {
      cursor += 1;
      continue;
    }

    const nextTag = html.indexOf('<', cursor);
    const end = nextTag < 0 ? html.length : nextTag;
    stack[stack.length - 1].text += decodeEntities(html.slice(cursor, end));
    cursor = end;
  }

  return root;
}

function descendants(node: HtmlNode, predicate: (candidate: HtmlNode) => boolean): HtmlNode[] {
  const matches: HtmlNode[] = [];
  const visit = (candidate: HtmlNode) => {
    if (predicate(candidate)) matches.push(candidate);
    candidate.children.forEach(visit);
  };
  visit(node);
  return matches;
}

function hasClass(node: HtmlNode, name: string): boolean {
  return (node.attrs.class ?? '').split(/\s+/).includes(name);
}

function textContent(node: HtmlNode): string {
  return `${node.text}${node.children.map(textContent).join('')}`.replace(/\s+/g, ' ').trim();
}

function absoluteUrl(raw: string, pageUrl: string, sameSiteOnly = false): string | undefined {
  if (!raw || raw.startsWith('data:') || raw.startsWith('javascript:')) return undefined;
  try {
    const url = new URL(raw, pageUrl);
    if (url.protocol !== 'https:') return undefined;
    if (sameSiteOnly && !SITE_HOSTS.has(url.hostname.toLowerCase())) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

function readPageTitle(root: HtmlNode): string {
  const heading = descendants(root, (node) => node.tag === 'h1')[0];
  if (heading) return textContent(heading);

  const title = descendants(root, (node) => node.tag === 'title')[0];
  return title
    ? textContent(title).replace(/\s*[–-]\s*Japanese ASMR\s*$/i, '').trim()
    : '';
}

/**
 * Pages that list works: the home page (with its sort/filter query), categories and single tags.
 * Index pages (/tags/, /cv/, /circles/), /info/, /request/ and the extended search are not lists
 * of works, and some are huge, so they're left out of the menu.
 */
export function isListingUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (!SITE_HOSTS.has(u.hostname.toLowerCase())) return false;
    return u.pathname === '/' || /^\/(?:category|tag)\/[^/]+/.test(u.pathname);
  } catch {
    return false;
  }
}

export function parseMenu(html: string): CatalogMenuEntry[] {
  const root = parseHtml(html);
  const menu = descendants(root, (node) => node.attrs.id === 'menu-slide-in')[0];
  if (!menu) throw parseError('This site changed; the adapter needs an update. (no menu on the page)');

  const entries = new Map<string, CatalogMenuEntry>();
  for (const anchor of descendants(menu, (node) => node.tag === 'a')) {
    const label = textContent(anchor);
    const url = absoluteUrl(anchor.attrs.href ?? '', 'https://japaneseasmr.com/', true);
    if (label && url && !url.endsWith('#') && isListingUrl(url) && !entries.has(url)) {
      entries.set(url, { label, url });
    }
  }
  return [...entries.values()];
}

/** ' "<title>"' of the page that was received, for error messages (says what the app got instead). */
function pageLabel(root: HtmlNode): string {
  const t = descendants(root, (n) => n.tag === 'title')[0];
  const text = t ? textContent(t).slice(0, 60) : '';
  return text ? ` "${text}"` : ' (page has no title)';
}

export function parseListing(html: string, pageUrl: string): CatalogListing {
  const root = parseHtml(html);
  const archive = descendants(root, (node) => hasClass(node, 'site-archive-posts'))[0];
  if (!archive) throw parseError(`This site changed; the adapter needs an update. (no list of works on the page${pageLabel(root)})`);

  const items = descendants(archive, (node) => hasClass(node, 'site-archive-post'))
    .map((card) => {
      const titleNode = descendants(card, (node) => hasClass(node, 'entry-title'))[0];
      const title = titleNode ? textContent(titleNode) : '';
      const itemLink = titleNode
        ? descendants(titleNode, (node) => node.tag === 'a')[0]
        : undefined;
      const url = itemLink
        ? absoluteUrl(itemLink.attrs.href ?? '', pageUrl, true)
        : undefined;
      if (!title || !url) return undefined;

      const image = descendants(card, (node) => node.tag === 'img')
        .map((node) => node.attrs['data-src'] || node.attrs['data-lazy-src'] || node.attrs.src || '')
        .map((src) => absoluteUrl(src, pageUrl))
        .find((src) => src !== undefined);
      return { title, url, ...(image ? { thumb: image } : {}) };
    })
    .filter((item): item is NonNullable<typeof item> => item !== undefined);

  const nextAnchor = descendants(root, (node) => node.tag === 'a' && hasClass(node, 'next'))
    .find((node) => absoluteUrl(node.attrs.href ?? '', pageUrl, true));
  const nextPage = nextAnchor
    ? absoluteUrl(nextAnchor.attrs.href ?? '', pageUrl, true)
    : undefined;

  const sorts = readSorts(root, pageUrl);
  return { items, ...(nextPage ? { nextPage } : {}), ...(sorts.length ? { sorts } : {}) };
}

/** The home page's list (newest works), possibly sorted or paged, but not a search or a tag. */
function isHomeList(pageUrl: string): boolean {
  try {
    const u = new URL(pageUrl);
    return /^\/(?:page\/\d+\/?)?$/.test(u.pathname) && !u.searchParams.has('s') && !u.searchParams.has('tag');
  } catch {
    return false;
  }
}

/**
 * The sort options a list offers: its own sort bar (`div.sort-type`, on tag, CV and search pages),
 * or on the home page the menu's "Sort posts by" links. Only the options are read; the app builds
 * the addresses itself (sort.ts), so a link that would drop a tag is never followed.
 */
function readSorts(root: HtmlNode, pageUrl: string): SortOption[] {
  const linksIn = (node: HtmlNode) =>
    descendants(node, (n) => n.tag === 'a')
      .map((a) => absoluteUrl(a.attrs.href ?? '', pageUrl, true))
      .filter((u): u is string => u !== undefined);
  const bar = descendants(root, (n) => hasClass(n, 'sort-type'))[0];
  if (bar) return sortOptionsFrom(linksIn(bar));
  if (!isHomeList(pageUrl)) return [];
  const menu = descendants(root, (n) => n.attrs.id === 'menu-slide-in')[0];
  return menu ? sortOptionsFrom(linksIn(menu).filter((u) => /[?&]orderby=/.test(u))) : [];
}

/** The site's "More Like This" box (YARPP) on an item page: up to 10 works, never the item itself. */
function readRelated(root: HtmlNode, pageUrl: string): CatalogListingItem[] {
  const box = descendants(root, (n) => hasClass(n, 'yarpp-related'))[0];
  if (!box) return [];
  const self = sameWork(pageUrl);
  const seen = new Set<string>();
  const out: CatalogListingItem[] = [];
  for (const a of descendants(box, (n) => n.tag === 'a')) {
    const url = absoluteUrl(a.attrs.href ?? '', pageUrl, true);
    if (!url || seen.has(sameWork(url)) || sameWork(url) === self) continue;
    const titleNode = descendants(a, (n) => hasClass(n, 'crp_title'))[0];
    const title = (titleNode ? textContent(titleNode) : '') || (a.attrs.title ?? '').trim();
    if (!title) continue;
    seen.add(sameWork(url));
    const img = descendants(a, (n) => n.tag === 'img')[0];
    const thumb = img ? imageSrc(img, pageUrl) : undefined;
    out.push({ title, url, ...(thumb ? { thumb } : {}) });
    if (out.length >= 10) break;
  }
  return out;
}

const sameWork = (url: string) => url.replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

export function parseItem(html: string, pageUrl: string): CatalogItem {
  const root = parseHtml(html);
  const title = readPageTitle(root);
  const mediaUrl = readMediaUrl(root, pageUrl);
  if (!title || !mediaUrl) {
    throw parseError(`This site changed; the adapter needs an update. (${!title ? 'no title' : 'no audio link'} on the item page${pageLabel(root)})`);
  }

  const thumb = readCover(root, pageUrl);
  const chapters = parseChapters(root);
  const description = readDescription(root, pageUrl);
  const gallery = readGallery(root, pageUrl, thumb, description);
  const info = readInfo(root, pageUrl);
  const related = readRelated(root, pageUrl);
  return {
    title,
    mediaUrl,
    ...(thumb ? { thumb } : {}),
    ...info,
    ...(gallery.length ? { gallery } : {}),
    ...(chapters ? { chapters } : {}),
    ...(description ? { description } : {}),
    comments: readComments(root, pageUrl),
    ...(related.length ? { related } : {}),
  };
}

const HLS_LINK = /\.m3u8?(?:[?#]|$)/i;
const AUDIO_FILE_LINK = /\.(?:mp3|m4a|aac|ogg|oga|opus|flac|wav)(?:[?#]|$)/i;

/**
 * The item's audio: the first HLS playlist (`.m3u8`) in a media element's `src`, else the first
 * real audio file. Never `.mp4`: the site's audio is HLS, and the `.mp4` files on its pages are
 * video ads, which can sit ABOVE the player (item-2.html). Position, classes and `data-poster`
 * are not relied on: the site's player script and its ads change those, and the page the app
 * reads live can differ from a saved one.
 */
function readMediaUrl(root: HtmlNode, pageUrl: string): string | undefined {
  const links = descendants(root, (node) => node.tag === 'source' || node.tag === 'video' || node.tag === 'audio')
    .map((node) => (node.attrs.src ?? '').trim())
    .filter(Boolean);
  const pick = links.find((src) => HLS_LINK.test(src)) ?? links.find((src) => AUDIO_FILE_LINK.test(src));
  return pick ? absoluteUrl(pick, pageUrl) : undefined;
}

/** An image element's real address: lazy-loading pages keep it in data-src until a script swaps it in. */
function imageSrc(node: HtmlNode, pageUrl: string): string | undefined {
  return [node.attrs['data-src'], node.attrs['data-lazy-src'], node.attrs['data-full'], node.attrs['data-img'], node.attrs.src]
    .map((v) => (v && /^(?:https?:)?\/\//i.test(v) ? absoluteUrl(v, pageUrl) : undefined))
    .find((v) => v !== undefined);
}

/**
 * The cover. The page as the server sends it has no `data-poster` (the player script adds that
 * later), so several places are tried: the player poster, the hidden `#img_cover_thumbnail`,
 * og:image, then the gallery's first image.
 */
function readCover(root: HtmlNode, pageUrl: string): string | undefined {
  const absolute = (v?: string) => (v && /^(?:https?:)?\/\//i.test(v) ? absoluteUrl(v, pageUrl) : undefined);
  for (const video of descendants(root, (n) => n.tag === 'video')) {
    const poster = absolute(video.attrs['data-poster']) ?? absolute(video.attrs.poster);
    if (poster) return poster;
  }
  const cover = descendants(root, (n) => n.attrs.id === 'img_cover_thumbnail')[0];
  const coverImg = cover && descendants(cover, (n) => n.tag === 'img')[0];
  const fromCover = coverImg && imageSrc(coverImg, pageUrl);
  if (fromCover) return fromCover;
  const og = descendants(root, (n) => n.tag === 'meta' && n.attrs.property?.toLowerCase() === 'og:image')[0];
  return absolute(og?.attrs.content) ?? galleryImages(root, pageUrl)[0];
}

/** Images in the site's gallery (`div.fotorama`): <img> children or <a href> links to images. */
function galleryImages(root: HtmlNode, pageUrl: string): string[] {
  const out: string[] = [];
  for (const box of descendants(root, (n) => hasClass(n, 'fotorama'))) {
    for (const n of descendants(box, (c) => c.tag === 'img' || c.tag === 'a')) {
      const href = n.attrs.href;
      const url = n.tag === 'img'
        ? imageSrc(n, pageUrl)
        : href && /\.(?:jpe?g|png|webp|gif)(?:[?#]|$)/i.test(href) && /^(?:https?:)?\/\//i.test(href)
          ? absoluteUrl(href, pageUrl)
          : undefined;
      if (url) out.push(url);
    }
  }
  return out;
}

/**
 * The gallery shown under the cover: the site's gallery images if the page has them, otherwise
 * the cover plus the description's images (on the site the gallery is exactly those). Deduped.
 */
function readGallery(root: HtmlNode, pageUrl: string, cover: string | undefined, description: DescriptionBlock[] | undefined): string[] {
  const fromGallery = galleryImages(root, pageUrl);
  const fromDesc = (description ?? []).flatMap((b) => (b.kind === 'image' ? [b.url] : []));
  const all = [cover, ...(fromGallery.length ? fromGallery : fromDesc)].filter((u): u is string => Boolean(u));
  return [...new Set(all)];
}

function dedupeLinks(links: CatalogLink[]): CatalogLink[] {
  const seen = new Set<string>();
  return links.filter((l) => !seen.has(l.url) && Boolean(seen.add(l.url)));
}

/**
 * RJ code, circle and voice actors. `p#work_title_jp` reads "[date][Circle] Title [RJ01234567]";
 * `p#voice_actors` reads "CV: Name, Name".
 */
function readInfo(
  root: HtmlNode,
  pageUrl: string,
): { rj?: string; circle?: string; circleUrl?: string; cv?: string; cvLinks?: CatalogLink[]; tags?: CatalogLink[] } {
  const byId = (id: string) => {
    const n = descendants(root, (c) => c.attrs.id === id)[0];
    return n ? textContent(n) : '';
  };
  const workTitle = byId('work_title_jp');
  const rj = (workTitle.match(/\b([RBV]J\d{6,8})\b/i) ??
    descendants(root, (n) => n.tag === 'p' && /^RJ Code:/i.test(textContent(n))).map((n) => textContent(n).match(/\b([RBV]J\d{6,8})\b/i))[0])?.[1];
  const circle = workTitle.match(/^\s*\[[^\]]*\]\s*\[([^\]]+)\]/)?.[1]?.trim();
  const cv = byId('voice_actors').replace(/^\s*CV\s*[:：]\s*/i, '').trim();

  // Tags: the "Tags:" line under the post (a[rel~=tag] inside p.post-tags).
  const links = (box: HtmlNode | undefined, rel: string): CatalogLink[] =>
    box
      ? descendants(box, (n) => n.tag === 'a' && (n.attrs.rel ?? '').split(/\s+/).includes(rel)).flatMap((n) => {
          const url = absoluteUrl(n.attrs.href ?? '', pageUrl, true);
          const label = textContent(n);
          return url && label ? [{ label, url }] : [];
        })
      : [];
  const tagBox = descendants(root, (n) => hasClass(n, 'post-tags'))[0];
  const tags = dedupeLinks(links(tagBox, 'tag'));
  // Circle: the category link in the post's tagline with the circle's name.
  const tagline = descendants(root, (n) => hasClass(n, 'entry-tagline'))[0];
  const norm = (t: string) => t.trim().toLowerCase();
  const circleUrl = circle ? links(tagline, 'category').find((l) => norm(l.label) === norm(circle))?.url : undefined;
  // Voice actors: each name that is also a tag links to that tag's listing.
  const cvLinks = cv
    ? cv
        .split(/\s*[,、，/／&]\s*/)
        .filter(Boolean)
        .flatMap((name) => {
          const hit = tags.find((t) => norm(t.label) === norm(name));
          return hit ? [{ label: name, url: hit.url }] : [];
        })
    : [];
  return {
    ...(rj ? { rj: rj.toUpperCase() } : {}),
    ...(circle ? { circle } : {}),
    ...(circleUrl ? { circleUrl } : {}),
    ...(cv ? { cv } : {}),
    ...(cvLinks.length ? { cvLinks } : {}),
    ...(tags.length ? { tags } : {}),
  };
}

/**
 * The work's description (the "作品内容" section, `#jp-desc`; `#englishDesc` if that's missing):
 * text blocks, small headings and images, in page order. Undefined when the page has none.
 */
function readDescription(root: HtmlNode, pageUrl: string): DescriptionBlock[] | undefined {
  const box =
    descendants(root, (node) => node.attrs.id === 'jp-desc')[0] ??
    descendants(root, (node) => node.attrs.id === 'englishDesc')[0];
  if (!box) return undefined;

  const blocks: DescriptionBlock[] = [];
  const seenImages = new Set<string>();
  const visit = (node: HtmlNode) => {
    if (node.tag === 'img') {
      const src = [node.attrs['data-src'], node.attrs['data-lazy-src'], node.attrs.src]
        .map((s) => absoluteUrl(s ?? '', pageUrl))
        .find((s) => s !== undefined);
      if (src && !seenImages.has(src)) {
        seenImages.add(src);
        blocks.push({ kind: 'image', url: src });
      }
      return;
    }
    if (/^h[1-6]$/.test(node.tag)) {
      const text = textContent(node);
      if (text) blocks.push({ kind: 'heading', text });
      return;
    }
    if (hasClass(node, 'c-productContent__text') || node.tag === 'p') {
      const text = blockText(node);
      if (text) blocks.push({ kind: 'text', text });
      return;
    }
    node.children.forEach(visit);
  };
  visit(box);
  return blocks.length ? blocks : undefined;
}

/** A comment page (`/<id>/comment-page-N/`) is the same post page with a different comment page. */
export function parseComments(html: string, pageUrl: string): CatalogComments {
  return readComments(parseHtml(html), pageUrl);
}

/** Text with paragraph and line breaks kept (comments are short, multi-line notes). */
function blockText(node: HtmlNode): string {
  // Source newlines are just whitespace; real breaks are <br> (LINE_BREAK, see parseHtml) and <p>.
  const walk = (n: HtmlNode): string => {
    const inner = `${n.text}${n.children.map(walk).join('')}`;
    return n.tag === 'p' || n.tag === 'div' ? `${inner}${LINE_BREAK}` : inner;
  };
  return walk(node)
    .replace(/[^\S\u2028]+/g, ' ')
    .split(LINE_BREAK)
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * WordPress comments: `ol.comment-list > li.comment.depth-N` with replies nested in `ul.children`.
 * Flattened in page order (replies right after their parent) with their depth.
 * The post page shows the NEWEST comment page; "« Previous" links to the older one.
 * No comment list → no comments (an empty list, not an error).
 */
function readComments(root: HtmlNode, pageUrl: string): CatalogComments {
  const list = descendants(root, (node) => node.tag === 'ol' && hasClass(node, 'comment-list'))[0];
  const items: CatalogComment[] = [];
  if (list) {
    for (const li of descendants(list, (node) => node.tag === 'li' && hasClass(node, 'comment'))) {
      const body = li.children.find((node) => hasClass(node, 'comment-body')) ?? li;
      const own = (pred: (n: HtmlNode) => boolean) =>
        descendants(body, pred).find((n) => !descendants(n, (x) => x !== n && x.tag === 'li').length);
      const content = own((n) => hasClass(n, 'comment-content'));
      const text = content ? blockText(content) : '';
      if (!text) continue;
      const author = own((n) => hasClass(n, 'fn'));
      const time = own((n) => n.tag === 'time');
      const depth = Number(/(?:^|\s)depth-(\d+)/.exec(li.attrs.class ?? '')?.[1] ?? '1');
      items.push({
        id: li.attrs.id ?? `c${items.length}`,
        author: (author ? textContent(author) : '') || 'Anonymous',
        ...(time?.attrs.datetime ? { date: time.attrs.datetime } : {}),
        text,
        depth: Number.isFinite(depth) && depth > 0 ? depth : 1,
      });
    }
  }

  const nav = descendants(root, (node) => node.tag === 'nav' && hasClass(node, 'comment-navigation'))[0];
  const prev = nav ? descendants(nav, (node) => node.tag === 'a' && hasClass(node, 'prev'))[0] : undefined;
  let olderUrl = prev ? absoluteUrl(prev.attrs.href ?? '', pageUrl, true) : undefined;
  if (olderUrl) {
    const u = new URL(olderUrl);
    u.hash = '';
    olderUrl = u.href;
  }
  return { items, ...(olderUrl ? { olderUrl } : {}) };
}

// ---- Compact pages for the offline cache (D45) ---------------------------------------------

/** Every element a parser above reads. Kept whole (with its subtree), in page order. */
function keepForParsers(node: HtmlNode): boolean {
  const id = node.attrs.id;
  return (
    node.tag === 'title' ||
    node.tag === 'h1' ||
    node.tag === 'video' ||
    node.tag === 'source' ||
    node.tag === 'audio' ||
    (node.tag === 'meta' && node.attrs.property?.toLowerCase() === 'og:image') ||
    id === 'img_cover_thumbnail' ||
    id === 'work_title_jp' ||
    id === 'voice_actors' ||
    (node.tag === 'p' && /^\s*RJ Code:/i.test(node.text)) ||
    hasClass(node, 'fotorama') ||
    (node.tag === 'p' && (hasClass(node, 'post-tags') || hasClass(node, 'entry-tagline'))) ||
    id === 'menu-slide-in' ||
    id === 'jp-desc' ||
    id === 'englishDesc' ||
    hasClass(node, 'site-archive-posts') ||
    hasClass(node, 'sort-type') ||
    hasClass(node, 'yarpp-related') ||
    (node.tag === 'a' && hasClass(node, 'next')) ||
    (node.tag === 'table' && id === 'plyr-chapter-playlist') ||
    (node.tag === 'ol' && hasClass(node, 'comment-list')) ||
    (node.tag === 'nav' && hasClass(node, 'comment-navigation'))
  );
}

/** Attributes no parser reads; dropped to save space. */
const DROP_ATTRS = new Set(['style', 'srcset', 'data-srcset', 'sizes', 'decoding', 'loading', 'aria-label', 'role', 'width', 'height', 'data-ll-status']);
const SKIP_TAGS = new Set(['script', 'style', 'svg', 'noscript', 'iframe', 'br']);

const escText = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (t: string) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Serialize so that parseHtml() gives back the same text and children. A node's text is written
 * before its children, matching how parseHtml collects it; <br> is already in the text as
 * LINE_BREAK, so the element itself is not written again.
 */
function serialize(node: HtmlNode): string {
  if (SKIP_TAGS.has(node.tag)) return '';
  const attrs = Object.entries(node.attrs)
    .filter(([name]) => !DROP_ATTRS.has(name))
    .map(([name, value]) => ` ${name}="${escAttr(value)}"`)
    .join('');
  if (VOID_TAGS.has(node.tag)) return `<${node.tag}${attrs}>`;
  // Runs of whitespace (but not LINE_BREAK) collapse to one space: every parser collapses them anyway.
  const text = node.text.replace(/[^\S\u2028]+/g, ' ');
  return `<${node.tag}${attrs}>${escText(text)}${node.children.map(serialize).join('')}</${node.tag}>`;
}

/** Top-most descendants matching `pred`, in page order. */
function topMost(node: HtmlNode, pred: (n: HtmlNode) => boolean): HtmlNode[] {
  const out: HtmlNode[] = [];
  const visit = (n: HtmlNode) => {
    if (pred(n)) out.push(n);
    else n.children.forEach(visit);
  };
  node.children.forEach(visit);
  return out;
}

/** A listing keeps only its cards, and each card only its title and images (what parseListing reads). */
function serializeArchive(archive: HtmlNode): string {
  const cards = topMost(archive, (n) => hasClass(n, 'site-archive-post'))
    .map((card) => {
      const parts = topMost(card, (n) => hasClass(n, 'entry-title') || n.tag === 'img').map(serialize).join('');
      return `<div class="site-archive-post">${parts}</div>`;
    })
    .join('');
  return `<div class="site-archive-posts">${cards}</div>`;
}

/**
 * Only the parts of a page the parsers read (menu, listing cards, next link, title, media,
 * chapters, comments): roughly a tenth of a stripped page, so the offline cache holds hundreds of
 * pages. Parsing the result gives the same output as parsing the full page (tested on every
 * fixture). Returns null when nothing recognisable is on the page (the caller keeps the page).
 */
export function compactPage(html: string): string | null {
  const root = parseHtml(html);
  const kept: string[] = [];
  const visit = (node: HtmlNode) => {
    if (keepForParsers(node)) {
      kept.push(hasClass(node, 'site-archive-posts') ? serializeArchive(node) : serialize(node));
      return;
    }
    node.children.forEach(visit);
  };
  visit(root);
  if (kept.length === 0) return null;
  const out = `<html><body>${kept.join('')}</body></html>`;
  // Safety net: if compacting lost anything a parser needs, keep the whole page instead.
  for (const mark of ['site-archive-posts', 'menu-slide-in', '.m3u8', 'plyr-chapter-playlist', 'sort-type', 'yarpp-related']) {
    if (html.includes(mark) && !out.includes(mark)) return null;
  }
  return out;
}

/** "01:10:02" / "7:36" → seconds. */
function clockToSeconds(text: string): number {
  const parts = text.trim().split(':').map((p) => Number(p));
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !Number.isFinite(p) || p < 0)) return NaN;
  return parts.reduce((total, p) => total * 60 + p, 0);
}

/**
 * Newer pages list chapters in a table under the player:
 * rows of `td.start_time` (anchor `data-value` = seconds) + `td.chapter_title`.
 * Older pages have no table → undefined (plays as one track). Fewer than 2 chapters → undefined.
 */
function parseChapters(root: HtmlNode): Chapter[] | undefined {
  const table = descendants(root, (node) => node.tag === 'table' && node.attrs.id === 'plyr-chapter-playlist')[0];
  if (!table) return undefined;

  const found: Chapter[] = [];
  let pendingStart = NaN;
  for (const cell of descendants(table, (node) => hasClass(node, 'chapter_list'))) {
    const anchor = descendants(cell, (node) => node.tag === 'a')[0];
    if (hasClass(cell, 'start_time')) {
      const fromAttr = anchor?.attrs['data-value'] ? Number(anchor.attrs['data-value']) : NaN;
      pendingStart = Number.isFinite(fromAttr) ? fromAttr : clockToSeconds(textContent(cell));
    } else if (hasClass(cell, 'chapter_title')) {
      const title = (anchor?.attrs['data-track-title'] || textContent(cell)).trim();
      // The header row ("トラックリスト") has no start time and is skipped here.
      if (Number.isFinite(pendingStart) && title) found.push({ title, start: pendingStart });
      pendingStart = NaN;
    }
  }

  const chapters = found
    .sort((a, b) => a.start - b.start)
    .filter((c, i, all) => i === 0 || c.start !== all[i - 1].start);
  return chapters.length >= 2 ? chapters : undefined;
}
