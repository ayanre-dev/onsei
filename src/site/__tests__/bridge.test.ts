import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseItem, parseListing, parseMenu } from '../../adapters/japaneseasmr/parse';
import { createNetClient } from '../../net/client';
import { memoryKV } from '../../net/persist';
import { allowNavigation, createBridge, createCoverState, isChallengeTitle, looksLikeChallenge, MAX_PAGE_CHARS, PAGE_SCRIPT, stripPage, type BridgeHandler } from '../bridge';

const HOSTS = ['japaneseasmr.com', 'www.japaneseasmr.com', 'challenges.cloudflare.com'];
const HOME = 'https://japaneseasmr.com/';
const ITEM = 'https://japaneseasmr.com/152833/';
const POLICY = { minIntervalMs: 3000 };
const PAGE = '<html><head><title>Ok</title><script>var x=1</script></head><body><p>hello</p></body></html>';
const CHALLENGE = '<html><head><title>Just a moment...</title></head><body><div id="challenge-running"></div></body></html>';

const fixtures = join(__dirname, '../../adapters/japaneseasmr/__tests__/fixtures');
const fixture = (n: string) => readFileSync(join(fixtures, n), 'utf8');

/** A fake WebView: records what the bridge asks it to do. */
function setup() {
  const bridge = createBridge({ allowedHosts: HOSTS });
  const navigations: string[] = [];
  const injected: string[] = [];
  /** Curtain scripts (reveal the check / stop a normal page) are kept apart from page fetches. */
  const curtain: string[] = [];
  const handler: BridgeHandler = {
    navigate: (u) => navigations.push(u),
    inject: (js) => injected.push(js),
  };
  bridge.register(handler);
  const net = createNetClient({
    fetch: bridge.webviewFetch,
    kv: memoryKV(),
    connectivity: async () => ({ online: true, cellular: false }),
    allowCellular: () => true,
    userBudget: () => undefined,
    random: () => 0,
  });
  const lastFetchId = () => {
    const m = /var id=(\d+)/.exec(injected[injected.length - 1] ?? '');
    return m ? Number(m[1]) : -1;
  };
  return { bridge, net, navigations, injected, curtain, lastFetchId };
}

/** Advance fake time until the promise settles. */
async function settle<T>(p: Promise<T>, ms = 120_000): Promise<{ value?: T; error?: any }> {
  let out: { value?: T; error?: any } | undefined;
  p.then((value) => (out = { value }), (error) => (out = { error }));
  for (let t = 0; t < ms && !out; t += 100) await jest.advanceTimersByTimeAsync(100);
  if (!out) throw new Error('did not settle');
  return out;
}

/** Let the pipeline reach the WebView (limiter, connectivity, ...). */
const reach = () => jest.advanceTimersByTimeAsync(10);

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-09T10:00:00'));
});
afterEach(() => jest.useRealTimers());

describe('bridge as the site fetch', () => {
  it('first request is a top-frame navigation; the page HTML comes back stripped', async () => {
    const { bridge, net, navigations, injected } = setup();
    const p = net.get(HOME, { policy: POLICY });
    await reach();
    expect(navigations).toEqual([HOME]);
    expect(injected).toHaveLength(0);
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME, title: 'Ok', html: PAGE });
    const r = (await settle(p)).value!;
    expect(r.status).toBe(200);
    expect(r.text).toContain('hello');
    expect(r.text).not.toContain('<script');
    expect(net.budget.used('japaneseasmr.com')).toBe(1);
  });

  it('once on the site, the next page is one same-origin fetch inside the page, ≥ 3 s later', async () => {
    const { bridge, net, navigations, injected, lastFetchId } = setup();
    const first = net.get(HOME, { policy: POLICY });
    await reach();
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME, title: 'Ok', html: PAGE });
    const doneAt = Date.now(); // the request ends here
    await settle(first);

    const second = net.get(ITEM, { policy: POLICY });
    for (let i = 0; i < 50 && injected.length === 0; i++) await jest.advanceTimersByTimeAsync(100);
    expect(Date.now() - doneAt).toBeGreaterThanOrEqual(3000);
    expect(navigations).toHaveLength(1);
    expect(injected[0]).toContain(JSON.stringify(ITEM));
    expect(injected[0]).toContain("credentials:'include'");
    bridge.onFetch({ onsei: 1, kind: 'fetch', id: lastFetchId(), status: 200, url: ITEM, headers: { 'content-type': 'text/html' }, text: PAGE });
    expect((await settle(second)).value!.text).toContain('hello');
  });

  it('a Cloudflare page during navigation → challenge error, exactly one request, no retry, breaker closed', async () => {
    const { bridge, net, navigations } = setup();
    const p = net.get(HOME, { policy: POLICY });
    await reach();
    bridge.onHttpError(403);
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME, title: 'Just a moment...', html: CHALLENGE });
    const r = await settle(p);
    expect(r.error.kind).toBe('challenge');
    expect(r.error.info.url).toBe(HOME);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(navigations).toHaveLength(1);
    expect(net.budget.used('japaneseasmr.com')).toBe(1);
    expect(net.backoff.openUntil('japaneseasmr.com')).toBeFalsy();
    expect(bridge.onChallenge).toBe(true);
  });

  it('a challenge on an in-page fetch → challenge error; the next request navigates instead', async () => {
    const { bridge, net, navigations, lastFetchId } = setup();
    const first = net.get(HOME, { policy: POLICY });
    await reach();
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME, title: 'Ok', html: PAGE });
    await settle(first);

    const second = net.get(ITEM, { policy: POLICY });
    for (let i = 0; i < 50 && lastFetchId() < 0; i++) await jest.advanceTimersByTimeAsync(100);
    bridge.onFetch({ onsei: 1, kind: 'fetch', id: lastFetchId(), status: 503, url: ITEM, headers: { 'cf-mitigated': 'challenge' }, text: CHALLENGE });
    expect((await settle(second)).error.kind).toBe('challenge');
    expect(net.backoff.openUntil('japaneseasmr.com')).toBeFalsy();
    expect(bridge.onSite).toBe(false);

    const third = net.get(HOME + 'page/2/', { policy: POLICY });
    for (let i = 0; i < 50 && navigations.length < 2; i++) await jest.advanceTimersByTimeAsync(100);
    expect(navigations).toEqual([HOME, HOME + 'page/2/']);
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME + 'page/2/', title: 'Ok', html: PAGE });
    await settle(third);
  });

  it('a challenge body without the header is still recognised', async () => {
    const { bridge, net, lastFetchId } = setup();
    const first = net.get(HOME, { policy: POLICY });
    await reach();
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME, title: 'Ok', html: PAGE });
    await settle(first);
    const second = net.get(ITEM, { policy: POLICY });
    for (let i = 0; i < 50 && lastFetchId() < 0; i++) await jest.advanceTimersByTimeAsync(100);
    bridge.onFetch({ onsei: 1, kind: 'fetch', id: lastFetchId(), status: 403, url: ITEM, headers: {}, text: CHALLENGE });
    expect((await settle(second)).error.kind).toBe('challenge');
  });

  it('after the person completes a check, the retry reuses the page they ended on (no new request)', async () => {
    const { bridge, navigations, injected } = setup();
    // Person finished the check in the visible WebView: a normal page loads with nothing pending.
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME, title: 'Ok', html: PAGE });
    const r = await bridge.webviewFetch(HOME);
    expect(await r.text()).toContain('hello');
    expect(navigations).toHaveLength(0);
    expect(injected).toHaveLength(0);
    // Only once.
    const again = bridge.webviewFetch(HOME);
    await reach();
    expect(injected).toHaveLength(1);
    bridge.register(null);
    await expect(again).rejects.toThrow();
  });

  it('recognises the check page by the title the WebView reports while it loads', () => {
    expect(isChallengeTitle('Just a moment...')).toBe(true);
    expect(isChallengeTitle('Attention Required! | Cloudflare')).toBe(true);
    expect(isChallengeTitle('Japanese ASMR – Japanese ASMR')).toBe(false);
    expect(isChallengeTitle('')).toBe(false);
  });

  it('never injects anything into a page it reads: no curtain, no stop (D49)', () => {
    const { bridge, injected } = setup();
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME, title: 'Just a moment...', html: CHALLENGE });
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME, title: 'Ok', html: PAGE });
    expect(injected).toEqual([]);
  });

  it('a page too large to parse is refused as 413: one request, no retry, nothing parsed', async () => {
    const { bridge, net, navigations } = setup();
    const p = net.get(HOME, { policy: POLICY });
    await reach();
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME, title: 'Big', html: 'x'.repeat(MAX_PAGE_CHARS + 1) });
    const r = await settle(p);
    expect(r.error?.kind).toBe('http');
    expect(navigations).toHaveLength(1);
    expect(PAGE_SCRIPT).toContain(String(MAX_PAGE_CHARS));
    expect(PAGE_SCRIPT).not.toContain('__onseiPage');
  });

  it('refuses URLs that are not the site', async () => {
    const { bridge } = setup();
    await expect(bridge.webviewFetch('https://evil.example/')).rejects.toThrow(/only loads the site/);
    await expect(bridge.webviewFetch('http://japaneseasmr.com/')).rejects.toThrow(/only loads the site/);
  });

  it('abort drops the pending request; a late answer is ignored', async () => {
    const { bridge } = setup();
    const ctrl = new AbortController();
    const p = bridge.webviewFetch(HOME, { signal: ctrl.signal });
    await reach();
    ctrl.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME, title: 'Ok', html: PAGE }); // no throw
  });

  it('times out after 15 s instead of hanging', async () => {
    const { bridge } = setup();
    const r = await settle(bridge.webviewFetch(HOME), 20_000);
    expect(String(r.error)).toMatch(/timed out/);
  });

  it('waits briefly for the WebView to mount instead of failing', async () => {
    const bridge = createBridge({ allowedHosts: HOSTS });
    const nav: string[] = [];
    const p = bridge.webviewFetch(HOME);
    await jest.advanceTimersByTimeAsync(500);
    bridge.register({ navigate: (u) => nav.push(u), inject: () => {} });
    await reach();
    expect(nav).toEqual([HOME]);
    bridge.onPage({ onsei: 1, kind: 'page', url: HOME, title: 'Ok', html: PAGE });
    expect((await p).status).toBe(200);
  });

  it('a breaker open on the site host means nothing reaches the WebView', async () => {
    const { net, navigations, injected } = setup();
    for (let i = 0; i < 4; i++) net.backoff.on429('japaneseasmr.com', null);
    expect((await settle(net.get(HOME, { policy: POLICY }))).error.kind).toBe('circuit');
    expect(navigations).toHaveLength(0);
    expect(injected).toHaveLength(0);
  });
});

describe('external navigation (opening a check)', () => {
  it('counts against the budget, waits for the limiter and is logged', async () => {
    const { net } = setup();
    const run = jest.fn(async () => {});
    await settle(net.external(HOME, { policy: POLICY }, run));
    expect(run).toHaveBeenCalledTimes(1);
    expect(net.budget.used('japaneseasmr.com')).toBe(1);
    expect(net.log.all()[0]).toMatchObject({ method: 'NAV', host: 'japaneseasmr.com' });
  });

  it('never runs while the breaker is open', async () => {
    const { net } = setup();
    for (let i = 0; i < 4; i++) net.backoff.on429('japaneseasmr.com', null);
    const run = jest.fn(async () => {});
    expect((await settle(net.external(HOME, {}, run))).error.kind).toBe('circuit');
    expect(run).not.toHaveBeenCalled();
  });
});

describe('navigation allow-list', () => {
  it('top frame: https to the site and Cloudflare only', () => {
    expect(allowNavigation('https://japaneseasmr.com/x/', true, HOSTS)).toBe(true);
    expect(allowNavigation('https://challenges.cloudflare.com/cdn-cgi/x', true, HOSTS)).toBe(true);
    expect(allowNavigation('http://japaneseasmr.com/', true, HOSTS)).toBe(false);
    expect(allowNavigation('https://ads.example/', true, HOSTS)).toBe(false);
    expect(allowNavigation('itms-apps://x', true, HOSTS)).toBe(false);
    expect(allowNavigation('about:blank', true, HOSTS)).toBe(true);
  });

  it('sub-frames: the site and Cloudflare only, so no ad frame loads', () => {
    expect(allowNavigation('https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x', false, HOSTS)).toBe(true);
    expect(allowNavigation('https://japaneseasmr.com/embed/', false, HOSTS)).toBe(true);
    expect(allowNavigation('about:srcdoc', false, HOSTS)).toBe(true);
    expect(allowNavigation('https://ads.example/frame', false, HOSTS)).toBe(false);
    expect(allowNavigation('https://googleads.g.doubleclick.net/x', false, HOSTS)).toBe(false);
    expect(allowNavigation('http://japaneseasmr.com/', false, HOSTS)).toBe(false);
    expect(allowNavigation('data:text/html,<p>ad</p>', false, HOSTS)).toBe(false);
    expect(allowNavigation('blob:https://japaneseasmr.com/1', false, HOSTS)).toBe(false);
    expect(allowNavigation('intent://x', false, HOSTS)).toBe(false);
    expect(allowNavigation('tel:123', false, HOSTS)).toBe(false);
  });
});

describe('challenge detection and stripping', () => {
  it('recognises the interstitial, not a normal page that mentions cloudflare', () => {
    expect(looksLikeChallenge(CHALLENGE, 403)).toBe(true);
    expect(looksLikeChallenge(CHALLENGE)).toBe(true);
    expect(looksLikeChallenge(fixture('home.html'))).toBe(false);
    expect(looksLikeChallenge(fixture('item-1.html'))).toBe(false);
  });

  it('parsers give identical results on stripped fixtures, at about a third of the size', () => {
    for (const [name, url] of [
      ['home.html', HOME],
      ['category-p1.html', 'https://japaneseasmr.com/tag/lovey-dovey/'],
      ['search.html', 'https://japaneseasmr.com/?s=test'],
    ] as const) {
      const raw = fixture(name);
      const small = stripPage(raw);
      expect(small.length).toBeLessThan(raw.length * 0.5);
      expect(parseListing(small, url)).toEqual(parseListing(raw, url));
      expect(parseMenu(small)).toEqual(parseMenu(raw));
    }
    const raw = fixture('item-1.html');
    expect(parseItem(stripPage(raw), ITEM)).toEqual(parseItem(raw, ITEM));
  });
});

describe('raw WebView messages', () => {
  it('ignores anything that is not ours and routes our page messages', async () => {
    const { bridge, navigations } = setup();
    const p = bridge.webviewFetch(HOME);
    await reach();
    expect(navigations).toEqual([HOME]);
    bridge.onMessage('not json');
    bridge.onMessage(JSON.stringify({ type: 'ad-tracker', html: 'x' }));
    bridge.onMessage(JSON.stringify({ onsei: 1, kind: 'page', url: HOME, title: 'Ok', html: PAGE }));
    expect((await p).status).toBe(200);
  });

  it('a page load failure rejects the pending navigation', async () => {
    const { bridge } = setup();
    const p = bridge.webviewFetch(HOME);
    await reach();
    bridge.onLoadFailed('offline');
    await expect(p).rejects.toThrow('offline');
  });
});

describe('check-screen cover (D54: the site is never shown)', () => {
  const CHECK = 'Just a moment...';
  const SITE = 'ASMR – Japanese ASMR';

  it('starts covered and stays covered for site pages, blank titles and errors', () => {
    const c = createCoverState();
    expect(c.checkOnScreen).toBe(false);
    c.loadStart(ITEM);
    c.report('');
    expect(c.checkOnScreen).toBe(false);
    c.report(SITE);
    expect(c.checkOnScreen).toBe(false);
    c.loadEnd(ITEM, SITE);
    expect(c.checkOnScreen).toBe(false);
    c.fail();
    expect(c.checkOnScreen).toBe(false);
  });

  it('uncovers for the check as soon as its own title is reported', () => {
    const c = createCoverState();
    c.loadStart(ITEM);
    c.report(CHECK);
    expect(c.checkOnScreen).toBe(true);
  });

  it('after the check passes, the old check title can NOT uncover the site page loading next', () => {
    const c = createCoverState();
    c.loadStart(ITEM);
    c.loadEnd(ITEM, CHECK);
    expect(c.checkOnScreen).toBe(true);
    // Cloudflare navigates to the site: load start, then events still carrying the old title.
    c.loadStart(ITEM);
    expect(c.checkOnScreen).toBe(false);
    c.report(CHECK); // navigation state fired with the load start
    c.report(CHECK); // early progress, old document still shown
    c.report(CHECK, true); // a cancelled load's page read of the old document
    expect(c.checkOnScreen).toBe(false);
    c.report(''); // new document committed, title not parsed yet
    expect(c.checkOnScreen).toBe(false);
    c.report(SITE);
    c.loadEnd(ITEM, SITE);
    expect(c.checkOnScreen).toBe(false);
  });

  it('a load end for some other URL than the one loading is not trusted as fresh', () => {
    const c = createCoverState();
    c.loadEnd(HOME, CHECK);
    c.loadStart(ITEM);
    c.loadEnd(HOME, CHECK); // late finish of the old document
    expect(c.checkOnScreen).toBe(false);
  });

  it('check shown again after a failed attempt: uncovered at its load end (same title)', () => {
    const c = createCoverState();
    c.loadEnd(ITEM, CHECK);
    c.loadStart(ITEM);
    c.report(CHECK);
    expect(c.checkOnScreen).toBe(false);
    c.loadEnd(`${ITEM}?__cf_chl_rt_tk=abc`, CHECK);
    expect(c.checkOnScreen).toBe(true);
  });

  it('a page read as a check by its HTML uncovers even with an unknown title', () => {
    const c = createCoverState();
    c.loadStart(ITEM);
    c.report('しばらくお待ちください', true);
    expect(c.checkOnScreen).toBe(true);
  });
});
