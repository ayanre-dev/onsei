import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppError } from '../../../errors';
import { LoadSession, type NetClient } from '../../../net/client';
import { adapterFor } from '../../registry';
import { parseItem, parseListing, parseMenu } from '../parse';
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
