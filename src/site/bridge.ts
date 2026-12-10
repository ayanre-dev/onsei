// The in-app browser as a `fetch` for the site's NetClient (CLAUDE.md M5, D27).
//
// The WebView a person got through Cloudflare loads each page; this module turns that into a
// Response the normal pipeline understands, so limiter, budget, breaker, cache and log all apply.
// Nothing here solves, skips or automates a challenge, and no cookie ever leaves the WebView.
//
// Two ways a page is loaded, both one request per call:
//   - navigate: the WebView is not on the site yet → top-frame navigation to the URL, then the
//     loaded document's HTML is read back.
//   - fetch: the WebView is on the site → same-origin fetch() inside the page.
// Calls arrive one at a time per host (the limiter guarantees it); a second concurrent call is
// rejected rather than queued here.

import { REQUEST_TIMEOUT_MS } from '../net/defaults';

export interface BridgeHandler {
  /** Top-frame navigation of the hidden WebView. */
  navigate(url: string): void;
  /** Run JavaScript in the current page. */
  inject(js: string): void;
}

export interface PageMessage {
  onsei: 1;
  kind: 'page';
  url: string;
  title: string;
  html: string;
}

export interface FetchMessage {
  onsei: 1;
  kind: 'fetch';
  id: number;
  status?: number;
  url?: string;
  headers?: Record<string, string>;
  text?: string;
  error?: string;
}

type Pending = {
  id: number;
  mode: 'navigate' | 'fetch';
  url: string;
  resolve: (r: Response) => void;
  reject: (e: Error) => void;
  /** HTTP status of the navigation, if the WebView reported an error status. */
  navStatus?: number;
  cleanup: () => void;
};

const CHALLENGE_HTML = /<title>\s*Just a moment|challenges\.cloudflare\.com\/cdn-cgi|cf-chl-|id="challenge-(?:form|running|stage)"/i;
const CHALLENGE_STATUS = new Set([403, 429, 503]);
const LAST_PAGE_REUSE_MS = 30_000;
const HANDLER_WAIT_MS = 5_000;

const sameDoc = (a: string, b: string) => {
  try {
    const x = new URL(a);
    const y = new URL(b);
    x.hash = '';
    y.hash = '';
    return x.href.replace(/\/$/, '') === y.href.replace(/\/$/, '');
  } catch {
    return false;
  }
};

/** True when an HTML document is a Cloudflare interstitial rather than the page asked for. */
/** Titles of Cloudflare's check pages, as the WebView reports them while they load. */
const CHALLENGE_TITLE = /just a moment|attention required|checking your browser|security check|cloudflare/i;
export const isChallengeTitle = (title: string | undefined) => Boolean(title && CHALLENGE_TITLE.test(title));

export function looksLikeChallenge(html: string, status = 200): boolean {
  if (!CHALLENGE_HTML.test(html)) return false;
  // A real page may mention cloudflare; the interstitial is short or comes with an error status.
  return CHALLENGE_STATUS.has(status) || html.length < 60_000;
}

/**
 * Drop what the parsers never read (scripts, styles, comments, inline SVG) so cached pages stay
 * small (~3× smaller on the saved fixtures). Parsers skip these tags anyway.
 */
export function stripPage(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<svg\b[\s\S]*?<\/svg\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/[ \t\r\n]{2,}/g, ' ');
}

function abortError(): Error {
  const e = new Error('Aborted');
  e.name = 'AbortError';
  return e;
}

function makeResponse(status: number, url: string, headers: Record<string, string>, text: string): Response {
  const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    status,
    url,
    ok: status >= 200 && status < 300,
    headers: { get: (n: string) => h.get(n.toLowerCase()) ?? null },
    text: async () => text,
    arrayBuffer: async () => new TextEncoder().encode(text).buffer,
  } as unknown as Response;
}

/** JS run inside the page for one same-origin request. Posts back status, a few headers, text. */
/**
 * Pages bigger than this are refused before they reach the app (answered as HTTP 413: no retry,
 * no breaker). Normal site pages are 0.3–0.4 M characters (a wide margin is left on purpose); parsing a multi-megabyte index page
 * (every CV or tag on the site) on the JS thread froze the app.
 */
export const MAX_PAGE_CHARS = 5_000_000;
/** Stands in for a page that was too large to send. */
const TOO_LARGE = '<!--onsei:too-large-->';

export function fetchScript(id: number, url: string, conditional: Record<string, string>): string {
  return `(function(){
  var id=${JSON.stringify(id)}, url=${JSON.stringify(url)}, extra=${JSON.stringify(conditional)};
  var post=function(o){o.onsei=1;o.kind='fetch';o.id=id;window.ReactNativeWebView.postMessage(JSON.stringify(o));};
  fetch(url,{credentials:'include',redirect:'follow',headers:extra}).then(function(r){
    return r.text().then(function(t){
      var h={};['content-type','cf-mitigated','retry-after','etag','last-modified'].forEach(function(k){var v=r.headers.get(k);if(v!=null)h[k]=v;});
      if(t.length>${MAX_PAGE_CHARS}){post({status:413,url:r.url,headers:{'content-type':'text/plain'},text:''});return;}
      post({status:r.status,url:r.url,headers:h,text:t});
    });
  }).catch(function(e){post({error:String(e)});});
})();true;`;
}

/** Read back the loaded document after a navigation. */
const POST_PAGE = `var html=document.documentElement.outerHTML;if(html.length>${MAX_PAGE_CHARS})html=${JSON.stringify(TOO_LARGE)};
  window.ReactNativeWebView.postMessage(JSON.stringify({onsei:1,kind:'page',url:location.href,title:document.title,html:html}));`;

/** Reports the page to the app once it has fully loaded (injected on load end). */
export const PAGE_SCRIPT = `(function(){
  ${POST_PAGE}
})();true;`;


/**
 * When the check screen may show the WebView (D54). Default-deny: only a FRESH report that the
 * current document is a Cloudflare check uncovers it. iOS fires load start while the old document
 * is still shown, and the next events (navigation state, early progress, a cancelled load's end)
 * still carry the old title; while a navigation is pending, reports with that old title are
 * ignored. A successful load end of the URL that started is fresh for certain.
 */
export function createCoverState() {
  let pending: { url: string; staleTitle: string } | null = null;
  let lastTitle = '';
  let checkOnScreen = false;
  // Scheme + host + path: Cloudflare may add or strip a `?__cf_chl…` query on the same page.
  const sameUrl = (a: string, b: string) => a.split(/[?#]/)[0] === b.split(/[?#]/)[0];
  return {
    get checkOnScreen() {
      return checkOnScreen;
    },
    loadStart(url: string) {
      pending = { url, staleTitle: lastTitle };
      checkOnScreen = false;
    },
    /** Title seen in a progress / navigation-state / page-read event. */
    report(title: string | undefined, isCheck = isChallengeTitle(title)) {
      const t = title ?? '';
      if (pending && t === pending.staleTitle) return;
      pending = null;
      lastTitle = t;
      checkOnScreen = isCheck;
    },
    /** Successful load end (not an error). */
    loadEnd(url: string, title: string | undefined) {
      if (pending && !sameUrl(url, pending.url)) return this.report(title);
      pending = null;
      lastTitle = title ?? '';
      checkOnScreen = isChallengeTitle(title);
    },
    /** Load error or the web process died: whatever is there, cover it. */
    fail() {
      checkOnScreen = false;
    },
  };
}

/**
 * Top frame and sub-frames alike: https to the site or Cloudflare only. Ad networks, trackers,
 * pop-unders and app links are refused as frames too, so no ad frame can ever load
 * (Cloudflare's check frame is on challenges.cloudflare.com, which stays allowed).
 */
export function allowNavigation(url: string, _isTopFrame: boolean, allowedHosts: readonly string[]): boolean {
  if (url === 'about:blank' || url.startsWith('about:srcdoc')) return true;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return u.protocol === 'https:' && allowedHosts.some((h) => h.toLowerCase() === u.hostname.toLowerCase());
}

export function createBridge(opts: {
  allowedHosts: readonly string[];
  timeoutMs?: number;
  /** Adapter's page compactor (keeps only what its parsers read); falls back to stripPage. */
  compact?: (html: string) => string | null;
}) {
  const timeoutMs = opts.timeoutMs ?? REQUEST_TIMEOUT_MS;
  /** Pages are shrunk before they reach siteNet (and so its cache). Challenge checks use the full page. */
  const shrink = (html: string) => opts.compact?.(html) ?? stripPage(html);
  const siteHosts = opts.allowedHosts.filter((h) => !h.endsWith('cloudflare.com'));
  let handler: BridgeHandler | null = null;
  /** The WebView holds a normal site page, so same-origin fetch() works. */
  let onSite = false;
  /** The WebView currently shows a Cloudflare check. */
  let onChallenge = false;
  let pending: Pending | null = null;
  /** A page the user brought up themselves (after a check). The next call for it reuses it once. */
  let lastPage: { url: string; html: string; at: number } | null = null;
  let nextId = 1;
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((l) => l());

  /** At startup a screen may ask before the WebView has mounted; wait briefly instead of failing. */
  let handlerWaiters: (() => void)[] = [];
  const waitForHandler = (signal?: AbortSignal | null) =>
    new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(t);
        signal?.removeEventListener('abort', done);
        handlerWaiters = handlerWaiters.filter((w) => w !== done);
        resolve();
      };
      const t = setTimeout(done, HANDLER_WAIT_MS);
      signal?.addEventListener('abort', done);
      handlerWaiters.push(done);
    });

  const isSiteUrl = (url: string) => {
    try {
      const u = new URL(url);
      return u.protocol === 'https:' && siteHosts.includes(u.hostname.toLowerCase());
    } catch {
      return false;
    }
  };

  function settle(p: Pending, r: Response | Error) {
    if (pending !== p) return;
    pending = null;
    p.cleanup();
    if (r instanceof Error) p.reject(r);
    else p.resolve(r);
  }

  /** The `fetch` handed to createNetClient for the site. */
  const webviewFetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!isSiteUrl(url)) throw new TypeError(`In-app browser only loads the site, not ${url}`);
    if (lastPage && sameDoc(lastPage.url, url) && Date.now() - lastPage.at < LAST_PAGE_REUSE_MS) {
      const page = lastPage;
      lastPage = null;
      return makeResponse(200, page.url, { 'content-type': 'text/html' }, shrink(page.html));
    }
    lastPage = null;
    const signal = init?.signal ?? undefined;
    if (!handler) await waitForHandler(signal);
    if (!handler) throw new TypeError('In-app browser is not ready');
    if (signal?.aborted) throw abortError();
    if (pending) throw new TypeError('In-app browser is busy');

    const headers = (init?.headers ?? {}) as Record<string, string>;
    const conditional: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      if (/^if-(none-match|modified-since)$/i.test(k)) conditional[k] = v;
    }

    const h = handler;
    return new Promise<Response>((resolve, reject) => {
      const id = nextId++;
      const mode = onSite && !onChallenge ? 'fetch' : 'navigate';
      const onAbort = () => settle(p, abortError());
      const timer = setTimeout(() => settle(p, new TypeError('In-app browser timed out')), timeoutMs);
      const p: Pending = {
        id,
        mode,
        url,
        resolve,
        reject,
        cleanup: () => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
        },
      };
      signal?.addEventListener('abort', onAbort);
      pending = p;
      if (mode === 'fetch') h.inject(fetchScript(id, url, conditional));
      else {
        onSite = false;
        h.navigate(url);
      }
    });
  }) as typeof fetch;

  return {
    webviewFetch,
    isSiteUrl,
    get onChallenge() {
      return onChallenge;
    },
    get onSite() {
      return onSite;
    },
    /** Top-frame navigation the user asked for (opening a check). Call only via NetClient.external. */
    navigateVisible(url: string) {
      if (!handler) throw new TypeError('In-app browser is not ready');
      if (!isSiteUrl(url)) throw new TypeError(`In-app browser only loads the site, not ${url}`);
      onSite = false;
      handler.navigate(url);
    },
    register(h: BridgeHandler | null) {
      handler = h;
      if (h) handlerWaiters.slice().forEach((w) => w());
      if (!h) {
        onSite = false;
        if (pending) settle(pending, new TypeError('In-app browser closed'));
      }
    },
    /** WebView reported an HTTP error status for the top-frame document. */
    onHttpError(status: number) {
      if (pending?.mode === 'navigate') pending.navStatus = status;
    },
    /** The WebView process died or the page failed to load at all. */
    onLoadFailed(message: string) {
      onSite = false;
      if (pending?.mode === 'navigate') settle(pending, new TypeError(message));
      changed();
    },
    /** A document finished loading (posted by PAGE_SCRIPT). */
    onPage(m: PageMessage) {
      if (m.html === TOO_LARGE || m.html.length > MAX_PAGE_CHARS) {
        onChallenge = false;
        onSite = isSiteUrl(m.url);
        if (pending?.mode === 'navigate') settle(pending, makeResponse(413, m.url, { 'content-type': 'text/plain' }, ''));
        changed();
        return;
      }
      const status = pending?.mode === 'navigate' ? (pending.navStatus ?? 200) : 200;
      const challengeShown = looksLikeChallenge(m.html, status);
      onChallenge = challengeShown;
      onSite = !challengeShown && isSiteUrl(m.url);
      if (pending?.mode === 'navigate') {
        const p = pending;
        settle(
          p,
          challengeShown
            ? makeResponse(status === 200 ? 403 : status, m.url, { 'cf-mitigated': 'challenge', 'content-type': 'text/html' }, '')
            : makeResponse(status, m.url, { 'content-type': 'text/html' }, shrink(m.html)),
        );
      } else if (!pending && onSite) {
        lastPage = { url: m.url, html: m.html, at: Date.now() };
      }
      changed();
    },
    /** Result of one in-page fetch (posted by fetchScript). */
    onFetch(m: FetchMessage) {
      if (!pending || pending.mode !== 'fetch' || pending.id !== m.id) return; // late or stale
      if (m.error != null || m.status == null) {
        settle(pending, new TypeError(m.error ?? 'In-app request failed'));
        return;
      }
      const headers = { ...(m.headers ?? {}) };
      const text = m.text ?? '';
      if (text.length > MAX_PAGE_CHARS) {
        settle(pending, makeResponse(413, m.url || pending.url, { 'content-type': 'text/plain' }, ''));
        return;
      }
      if (!headers['cf-mitigated'] && looksLikeChallenge(text, m.status)) headers['cf-mitigated'] = 'challenge';
      if (headers['cf-mitigated']) onSite = false; // next request must be a navigation
      const html = /html/i.test(headers['content-type'] ?? 'text/html');
      settle(pending, makeResponse(m.status, m.url || pending.url, headers, html ? shrink(text) : text));
    },
    /** Parse a raw postMessage payload; ignores anything that isn't ours. */
    /** Returns the title of a page that was just read (a load-end report), else null. */
    onMessage(raw: string): { title: string; challenge: boolean } | null {
      let m: PageMessage | FetchMessage;
      try {
        m = JSON.parse(raw);
      } catch {
        return null;
      }
      if (!m || m.onsei !== 1) return null;
      if (m.kind === 'page') {
        this.onPage(m);
        return { title: typeof m.title === 'string' ? m.title : '', challenge: onChallenge };
      }
      if (m.kind === 'fetch') this.onFetch(m);
      return null;
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

export type Bridge = ReturnType<typeof createBridge>;
