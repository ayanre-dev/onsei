import { parseError } from '../../errors';
import type { Chapter } from '../../types';
import type {
  CatalogComment,
  CatalogComments,
  CatalogItem,
  CatalogListing,
  CatalogMenuEntry,
} from '../types';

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

export function parseMenu(html: string): CatalogMenuEntry[] {
  const root = parseHtml(html);
  const menu = descendants(root, (node) => node.attrs.id === 'menu-slide-in')[0];
  if (!menu) throw parseError('This site changed; the adapter needs an update.');

  const entries = new Map<string, CatalogMenuEntry>();
  for (const anchor of descendants(menu, (node) => node.tag === 'a')) {
    const label = textContent(anchor);
    const url = absoluteUrl(anchor.attrs.href ?? '', 'https://japaneseasmr.com/', true);
    if (label && url && !url.endsWith('#') && !entries.has(url)) {
      entries.set(url, { label, url });
    }
  }
  return [...entries.values()];
}

export function parseListing(html: string, pageUrl: string): CatalogListing {
  const root = parseHtml(html);
  const archive = descendants(root, (node) => hasClass(node, 'site-archive-posts'))[0];
  if (!archive) throw parseError('This site changed; the adapter needs an update.');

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

  return { items, ...(nextPage ? { nextPage } : {}) };
}

export function parseItem(html: string, pageUrl: string): CatalogItem {
  const root = parseHtml(html);
  const title = readPageTitle(root);
  const mediaNode = descendants(root, (node) =>
    (node.tag === 'source' || node.tag === 'video') &&
    /\.(?:m3u8|mp4|mp3|m4a|aac|ogg|wav)(?:[?#]|$)/i.test(node.attrs.src ?? ''),
  )[0];
  const mediaUrl = mediaNode
    ? absoluteUrl(mediaNode.attrs.src ?? '', pageUrl)
    : undefined;
  if (!title || !mediaUrl) throw parseError('This site changed; the adapter needs an update.');

  const video = descendants(root, (node) =>
    node.tag === 'video' && Boolean(node.attrs['data-poster']),
  )[0];
  const openGraphImage = descendants(root, (node) =>
    node.tag === 'meta' && node.attrs.property?.toLowerCase() === 'og:image',
  )[0];
  const thumb = absoluteUrl(
    video?.attrs['data-poster'] ?? openGraphImage?.attrs.content ?? '',
    pageUrl,
  );

  const chapters = parseChapters(root);
  return {
    title,
    mediaUrl,
    ...(thumb ? { thumb } : {}),
    ...(chapters ? { chapters } : {}),
    comments: readComments(root, pageUrl),
  };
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
