import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppError } from '../../../errors';
import { LoadSession, type NetClient } from '../../../net/client';
import { adapterFor } from '../../registry';
import { tagSlug, tagsUrl } from '../index';
import { compactPage, isListingUrl, parseComments, parseItem, parseListing, parseMenu } from '../parse';
import { stripPage } from '../../../site/bridge';

const fixtures = join(__dirname, 'fixtures');
const readFixture = (name: string) => readFileSync(join(fixtures, name), 'utf8');

describe('JapaneseASMR catalog parsers', () => {
  it('reads unique, same-site navigation entries from the saved menu', () => {
    const menu = parseMenu(readFixture('home.html'));
    expect(menu.length).toBeGreaterThan(0);
    expect(menu.every((entry) => new URL(entry.url).hostname === 'japaneseasmr.com')).toBe(true);
    expect(new Set(menu.map((entry) => entry.url)).size).toBe(menu.length);
  });

  it('stacks tags the way the site documents (/tag/a+b/), with a query via WordPress tag=a+b', () => {
    expect(tagSlug('https://japaneseasmr.com/tag/pure-love/')).toBe('pure-love');
    expect(tagSlug('https://japaneseasmr.com/tag/%E9%AB%98%E9%87%8E%E9%9B%B6/')).toBe('%e9%ab%98%e9%87%8e%e9%9b%b6');
    expect(tagSlug('https://japaneseasmr.com/tag/a+b/')).toBeUndefined();
    expect(tagSlug('https://japaneseasmr.com/category/x/')).toBeUndefined();
    expect(tagsUrl(['pure-love', 'blowjob-fellatio'])).toBe('https://japaneseasmr.com/tag/pure-love+blowjob-fellatio/');
    expect(tagsUrl(['binaural'], 'whisper -2020')).toBe('https://japaneseasmr.com/?s=whisper%20-2020&tag=binaural');
    expect(isListingUrl(tagsUrl(['a', 'b']))).toBe(true);
  });

  it('leaves index pages (tags, CV, circles, info, request, extended search) out of the menu', () => {
    const urls = parseMenu(readFixture('home.html')).map((m) => new URL(m.url).pathname);
    for (const p of ['/tags/', '/cv/', '/circles/', '/info/', '/request/', '/extended-search/']) expect(urls).not.toContain(p);
    expect(urls).toContain('/category/rating/sfw/');
    expect(urls).toContain('/');
  });

  it('parses listing titles, item URLs, lazy thumbnails, and next-page links', () => {
    const listing = parseListing(
      readFixture('category-p1.html'),
      'https://japaneseasmr.com/tag/lovey-dovey/',
    );
    expect(listing.items.length).toBeGreaterThan(0);
    expect(listing.items[0].url).toBe('https://japaneseasmr.com/152833/');
    expect(listing.items[0].title).toBeTruthy();
    expect(listing.items[0].thumb).toMatch(/^https:\/\/pic\.weeabo0\.xyz\//);
    expect(listing.nextPage).toContain('/page/2/');
  });

  it('parses search result cards and their pagination', () => {
    const listing = parseListing(
      readFixture('search.html'),
      'https://japaneseasmr.com/?s=test',
    );
    expect(listing.items[0].url).toBe('https://japaneseasmr.com/148038/');
    expect(listing.nextPage).toContain('?s=');
  });

  it('extracts the page title, HLS media URL, and poster from an item page', () => {
    const item = parseItem(
      readFixture('item-1.html'),
      'https://japaneseasmr.com/152833/',
    );
    expect(item.title).toBeTruthy();
    expect(item.mediaUrl).toBe('https://v.weeab0o.xyz/RJ01780317.m3u8');
    expect(item.thumb).toBe('https://pic.weeabo0.xyz/RJ01780317_img_main.jpg');
    // The track-list table under the player (header row skipped).
    expect(item.chapters?.slice(0, 3)).toEqual([
      { title: '01.「幼馴染は人気同人声優」', start: 0 },
      { title: '02.「幼馴染の癒やし耳かき」', start: 456 },
      { title: '03.「マイク越しには言えない気持ち」', start: 1308 },
    ]);
    expect(item.chapters?.some((c) => c.title === 'トラックリスト')).toBe(false);
  });

  it('takes the HLS audio, not a video ad above the player (item-2: ad <video> comes first)', () => {
    const item = parseItem(readFixture('item-2.html'), 'https://japaneseasmr.com/153114/');
    expect(item.title).toBe('鳥籠のサンドリヨン2');
    expect(item.mediaUrl).toBe('https://v.weeab0o.xyz/RJ01782283.m3u8');
    expect(item.thumb).toBe('https://pic.weeabo0.xyz/RJ01782283_img_main.jpg');
  });

  it('never takes an .mp4 (ads), wherever it sits, and says so when no audio link is left', () => {
    const page = (body: string) => `<html><head><title>T – Japanese ASMR</title></head><body><h1>T</h1>${body}</body></html>`;
    const ad = '<video loop src="https://z6v2p9a8.bkcdn.net/library/1/ad.mp4"></video><video><source src="https://n2j9y0x0.bxcdn.net/a/b.mp4"></video>';
    const player = '<video crossorigin src="blob:https://japaneseasmr.com/x"><source src="https://v.weeab0o.xyz/RJ1.m3u8"></video>';
    const url = 'https://japaneseasmr.com/1/';
    expect(parseItem(page(ad + player), url).mediaUrl).toBe('https://v.weeab0o.xyz/RJ1.m3u8');
    expect(parseItem(page(player + ad), url).mediaUrl).toBe('https://v.weeab0o.xyz/RJ1.m3u8');
    // HLS wins over an audio file; an audio file is still accepted when there is no playlist.
    expect(parseItem(page(ad + '<audio src="https://a.example/x.mp3"></audio>' + player), url).mediaUrl).toBe('https://v.weeab0o.xyz/RJ1.m3u8');
    expect(parseItem(page(ad + '<audio src="https://a.example/x.mp3?t=1"></audio>'), url).mediaUrl).toBe('https://a.example/x.mp3?t=1');
    expect(() => parseItem(page(ad), url)).toThrow('no audio link');
    expect(() => parseItem(page('<video src="blob:https://japaneseasmr.com/x"></video>'), url)).toThrow('no audio link');
  });

  it('reads the RJ code, circle and voice actors, and builds the gallery from the cover and description images', () => {
    const item = parseItem(readFixture('item-1.html'), 'https://japaneseasmr.com/152833/');
    expect(item.rj).toBe('RJ01780317');
    expect(item.circle).toBe('Clover Voice');
    expect(item.cv).toBe('高野零');
    expect(item.gallery?.[0]).toBe('https://pic.weeabo0.xyz/RJ01780317_img_main.jpg');
    expect(item.gallery).toEqual(expect.arrayContaining([
      'https://img.weeabo0.xyz/images/e1cb54764d9fa2d095a4e41582c99d0e.jpg',
      'https://img.weeabo0.xyz/images/7a842cc33bf2f4f8bc4463b8d92c2b19.jpg',
      'https://img.weeabo0.xyz/images/f3d1f0654e70717a43043d483850104e.jpg',
    ]));
    expect(new Set(item.gallery).size).toBe(item.gallery?.length);
  });

  it('links the circle, each voice actor and every tag to their site listings', () => {
    const item = parseItem(readFixture('item-1.html'), 'https://japaneseasmr.com/152833/');
    expect(item.circleUrl).toBe('https://japaneseasmr.com/category/clover-voice/');
    expect(item.cvLinks).toEqual([{ label: '高野零', url: 'https://japaneseasmr.com/tag/%e9%ab%98%e9%87%8e%e9%9b%b6/' }]);
    expect(item.tags?.length).toBeGreaterThan(10);
    expect(item.tags).toContainEqual({ label: 'Co-sleeping', url: 'https://japaneseasmr.com/tag/co-sleeping/' });
    expect(item.tags?.every((t) => new URL(t.url).hostname === 'japaneseasmr.com')).toBe(true);
  });

  it('finds the cover without the player script (raw server page) and reads a raw fotorama gallery', () => {
    const raw = readFixture('item-1.html').replace(/ data-poster="[^"]*"/g, '');
    expect(parseItem(raw, 'https://japaneseasmr.com/152833/').thumb).toBe('https://pic.weeabo0.xyz/RJ01780317_img_main.jpg');

    const page = `<h1>T</h1><video><source src="https://v.example/a.m3u8"></video>
      <div class="fotorama" data-nav="thumbs"><img src="https://img.example/1.jpg"><img data-src="https://img.example/2.jpg" src="data:image/svg+xml,x">
      <a href="https://img.example/3.png"></a><img src="./local_files/4.jpg"></div>`;
    const item = parseItem(page, 'https://japaneseasmr.com/1/');
    expect(item.thumb).toBe('https://img.example/1.jpg');
    expect(item.gallery).toEqual(['https://img.example/1.jpg', 'https://img.example/2.jpg', 'https://img.example/3.png']);
    expect(compactPage(page) && parseItem(compactPage(page)!, 'https://japaneseasmr.com/1/').gallery).toEqual(item.gallery);
  });

  it('reads chapters from the time text when data-value is missing, and none from older pages', () => {
    const page = (table: string) =>
      `<h1>T</h1><video data-poster="https://pic.example/x.jpg"><source src="https://v.example/a.m3u8"></video>${table}`;
    const item = parseItem(
      page(`<table id="plyr-chapter-playlist"><tr><td class="chapter_list start_time"><a>00:00:00</a></td>
        <td class="chapter_list chapter_title"><a>One</a></td></tr><tr><td class="chapter_list start_time"><a>1:02:03</a></td>
        <td class="chapter_list chapter_title"><a>Two</a></td></tr></table>`),
      'https://japaneseasmr.com/1/',
    );
    expect(item.chapters).toEqual([{ title: 'One', start: 0 }, { title: 'Two', start: 3723 }]);
    expect(parseItem(page(''), 'https://japaneseasmr.com/1/').chapters).toBeUndefined();
  });

  it('reads the comment page shown on the item page, with replies and the older-page link', () => {
    const url = 'https://japaneseasmr.com/152833/';
    const { comments } = parseItem(readFixture('item-1.html'), url);
    expect(comments?.items).toHaveLength(20);
    expect(comments?.items[0]).toMatchObject({
      id: 'comment-549906',
      author: 'Anonymous',
      date: '2026-12-08T08:02:42+09:00',
      depth: 1,
    });
    expect(comments?.items[0].text.length).toBeGreaterThan(0);
    expect(comments?.items.map((c) => c.depth).filter((d) => d > 1)).toHaveLength(13);
    // A reply never carries its child's text.
    expect(comments?.items.every((c) => !c.text.includes('Reply'))).toBe(true);
    expect(comments?.olderUrl).toBe('https://japaneseasmr.com/152833/comment-page-1/');
    expect(parseComments(stripPage(readFixture('item-1.html')), url)).toEqual(comments);
  });

  it('reads the description: text with line breaks, headings and images, in page order', () => {
    const { description } = parseItem(readFixture('item-1.html'), 'https://japaneseasmr.com/152833/');
    expect(description).toBeDefined();
    const images = description!.filter((b) => b.kind === 'image');
    expect(images[0]).toEqual({ kind: 'image', url: 'https://img.weeabo0.xyz/images/e1cb54764d9fa2d095a4e41582c99d0e.jpg' });
    expect(new Set(images.map((b) => (b.kind === 'image' ? b.url : ''))).size).toBe(images.length);
    const texts = description!.filter((b) => b.kind === 'text').map((b) => (b.kind === 'text' ? b.text : ''));
    expect(texts.some((t) => t.startsWith('人気同人声優を演じた高野零さんの\n直筆サイン色紙'))).toBe(true);
    expect(description).toContainEqual({ kind: 'heading', text: 'クレジット' });
    // No placeholder data: images.
    expect(images.every((b) => b.kind === 'image' && b.url.startsWith('https://'))).toBe(true);
  });

  it('has no description when the page has no description section', () => {
    const page = `<h1>T</h1><video data-poster="https://pic.example/x.jpg"><source src="https://v.example/a.m3u8"></video>`;
    expect(parseItem(page, 'https://japaneseasmr.com/1/').description).toBeUndefined();
  });

  it('keeps line breaks inside a comment and reports no comments as an empty list', () => {
    const page = (list: string) =>
      `<h1>T</h1><video data-poster="https://pic.example/x.jpg"><source src="https://v.example/a.m3u8"></video>${list}`;
    const { comments } = parseItem(
      page(`<ol class="comment-list"><li id="comment-1" class="comment depth-1"><article class="comment-body">
        <cite class="fn">Ann</cite><div class="comment-content"><p>line one<br>
        line two</p><p>second   paragraph</p></div></article>
        <ul class="children"><li id="comment-2" class="comment depth-2"><article class="comment-body">
        <cite class="fn"><a href="https://x.example">Bob</a></cite><div class="comment-content"><p>reply</p></div></article></li></ul>
        </li></ol>`),
      'https://japaneseasmr.com/1/',
    );
    expect(comments).toEqual({
      items: [
        { id: 'comment-1', author: 'Ann', text: 'line one\nline two\nsecond paragraph', depth: 1 },
        { id: 'comment-2', author: 'Bob', text: 'reply', depth: 2 },
      ],
    });
    expect(parseItem(page(''), 'https://japaneseasmr.com/1/').comments).toEqual({ items: [] });
  });

  it.each([
    ['home.html', 'https://japaneseasmr.com/', 'listing'],
    ['category-p1.html', 'https://japaneseasmr.com/tag/lovey-dovey/', 'listing'],
    ['search.html', 'https://japaneseasmr.com/?s=test', 'listing'],
    ['item-1.html', 'https://japaneseasmr.com/152833/', 'item'],
    ['item-2.html', 'https://japaneseasmr.com/153114/', 'item'],
    ['tag.html', 'https://japaneseasmr.com/tag/pure-love/', 'listing'],
    ['tags.html', 'https://japaneseasmr.com/tag/pure-love+whispering/', 'listing'],
    ['wordandtag.html', 'https://japaneseasmr.com/?s=%E3%83%84%E3%82%A4%E3%83%B3&tag=pure-love', 'listing'],
  ])('compacted %s parses exactly like the full page and is much smaller', (name, url, kind) => {
    const raw = readFixture(name);
    const small = compactPage(raw)!;
    expect(small).toBeTruthy();
    const all = (html: string) => {
      const attempt = <T,>(f: () => T) => {
        try {
          return f();
        } catch (e) {
          return e instanceof AppError ? `error:${e.kind}` : e;
        }
      };
      return {
        menu: attempt(() => parseMenu(html)),
        ...(kind === 'listing' ? { listing: attempt(() => parseListing(html, url)) } : {}),
        ...(kind === 'item' ? { item: attempt(() => parseItem(html, url)) } : {}),
        ...(kind === 'item' ? { comments: attempt(() => parseComments(html, url)) } : {}),
      };
    };
    expect(all(small)).toEqual(all(raw));
    // Compacting the stripped page (what older cache entries hold) gives the same result too.
    expect(all(compactPage(stripPage(raw))!)).toEqual(all(raw));
    expect(small.length).toBeLessThan(stripPage(raw).length / 2);
    console.log(`${name}: full ${raw.length}, stripped ${stripPage(raw).length}, compact ${small.length}`);
  });

  it('a page without a list names the page it got, so a wrong page is easy to spot', () => {
    expect(() => parseListing('<html><head><title>Just a moment...</title></head><body></body></html>', 'https://japaneseasmr.com/'))
      .toThrow('(no list of works on the page "Just a moment...")');
  });

  it('compactPage returns null for pages it does not recognise', () => {
    expect(compactPage('<html><body><p>Just a moment...</p></body></html>')).toBeNull();
  });

  it('keeps chapters after the cache strips the page', () => {
    const raw = readFixture('item-1.html');
    const url = 'https://japaneseasmr.com/152833/';
    expect(parseItem(stripPage(raw), url).chapters).toEqual(parseItem(raw, url).chapters);
  });

  it('reports a layout mismatch as a parse error', () => {
    try {
      parseListing('<html><body>unrecognized layout</body></html>', 'https://japaneseasmr.com/');
      throw new Error('Expected parseListing to reject the layout');
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      expect(error.kind).toBe('parse');
    }
  });

  it('resolves pages only through the WebView-backed transport', async () => {
    const adapter = adapterFor('https://japaneseasmr.com/152833/');
    const response = {
      status: 200,
      text: readFixture('item-1.html'),
      url: 'https://japaneseasmr.com/152833/',
      header: () => null,
      fromCache: false,
      rangeIgnored: false,
    };
    const get: NetClient['get'] = jest.fn().mockResolvedValue(response);
    const net: NetClient = { get };
    const session = new LoadSession();

    await expect(adapter.resolve('https://japaneseasmr.com/152833/', {
      net,
      session,
      transport: 'native',
      bypassCache: false,
    })).rejects.toMatchObject({ kind: 'catalog' });
    expect(get).not.toHaveBeenCalled();

    await expect(adapter.resolve('https://japaneseasmr.com/152833/', {
      net,
      session,
      transport: 'webview',
      bypassCache: false,
    })).resolves.toMatchObject({
      title: expect.any(String),
      mediaUrl: 'https://v.weeab0o.xyz/RJ01780317.m3u8',
    });
    expect(get).toHaveBeenCalledWith(
      'https://japaneseasmr.com/152833/',
      expect.objectContaining({ cache: true, bypassCache: false }),
    );
  });
});
