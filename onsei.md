# Personal Audio Streaming Player — Project Plan

Dec 8, 2026 · @claudster dingerson

## Overview

A sideloaded iOS app, built with Expo and React Native, that streams long single-file MP3 releases with embedded chapters. It is designed so that any one website plugs in later as an isolated adapter. The rest of the app never knows which site it is talking to.

- **Scope:** personal use on your own device. No backend, no accounts, no sync, no distribution.
- **Input:** you paste a page URL or a direct MP3 URL. The site adapter turns it into a playable item.
- **Chapters:** read from the MP3's ID3v2 `CHAP` frames in TypeScript. There's no native module.
- **Network posture:** behaves like one person listening, never like a crawler. Section "Network etiquette" sets hard limits that every adapter inherits.
- **Open decision:** which website(s) to support. Everything site-specific lives in `src/adapters/<site>/`, so that choice doesn't affect the rest of the build.

## Technology stack

Every choice is pure TypeScript except RNTP, which is why a dev build is needed instead of Expo Go.

| Layer | Choice | Why |
| --- | --- | --- |
| Language | TypeScript (strict) | Typed adapter contract; safer binary parsing |
| Framework | Expo SDK (latest) + dev build | Expo Go can't load RNTP's native code |
| Navigation | expo-router | File-based routes under `app/` |
| Audio | react-native-track-player (RNTP) v4 | Background audio, lock screen, custom headers |
| Chapters | Own ID3v2 parser in `src/chapters/` | AVFoundation MP3 chapter support is unreliable |
| In-app browser | react-native-webview | Only for adapters that need a sign-in page |
| Cookies | @react-native-cookies/cookies | Reads the WebView cookie store |
| Secure storage | expo-secure-store | Cookies, tokens |
| Prefs storage | @react-native-async-storage/async-storage | Sources, library, settings, resume positions |
| Lists | @shopify/flash-list | Long chapter lists (50+) |
| Connectivity | @react-native-community/netinfo | Pause/resume on network loss, cellular toggle |
| Tests | Jest + jest-expo | Parser and adapter fixtures, no device needed |
| Build | EAS Build or Xcode + free Apple ID | Ad hoc `.ipa` or weekly re-sign |

Don't use `expo-av` (deprecated) or `expo-audio` (no reliable custom headers). Before M1, confirm the pinned RNTP version runs on the New Architecture, which recent Expo SDKs require.

## Architecture

The app has one gate to the website: `src/net/`. The site adapter (dashed) is the only part that changes when the website is decided.

&#91;embedded content: app architecture · 7 parts, 1 gate to the site\]

Screens ask the library store for items; the store calls the adapter to resolve a URL, and the player asks the chapter parser for markers. Both go through the network layer. Only the audio stream itself bypasses it, because AVPlayer opens that connection natively, and `loadItem.ts` keeps it to one stream at a time after a probe through `src/net/`.

## Directory structure

Three folders do the important work: `src/adapters/` holds everything site-specific, `src/net/` is the only code allowed to make HTTP requests, and `src/player/loadItem.ts` is the only code that touches the playback queue.

```
audio-player/
├── app/                          # expo-router screens (UI only, no fetch calls)
│   ├── _layout.tsx               # root stack; calls setupPlayer() once
│   ├── (tabs)/
│   │   ├── _layout.tsx           # tab bar
│   │   ├── library.tsx           # item list, "paste URL" box
│   │   ├── sources.tsx           # list of configured sites
│   │   └── settings.tsx          # cellular, request budget, clear cookies
│   ├── player/[id].tsx           # transport, scrubber, chapter list
│   ├── source/[id].tsx           # add/edit a source (label, base URL, headers)
│   └── source/login.tsx          # WebView sign-in, only if adapter.needsWebLogin
│
├── src/
│   ├── adapters/                 # ── THE SITE-SPECIFIC PART (to be decided) ──
│   │   ├── types.ts              # SiteAdapter interface + AdapterPolicy
│   │   ├── registry.ts           # adapterFor(url); generic is always last
│   │   ├── generic/
│   │   │   └── index.ts          # direct .mp3 URLs, no page parsing
│   │   └── _template/            # copy this folder to add a site
│   │       ├── index.ts          # implements SiteAdapter
│   │       ├── parse.ts          # HTML/JSON → { title, mediaUrl, chapters? }
│   │       ├── policy.ts         # this site's rate limits (can only be stricter)
│   │       └── __tests__/
│   │           ├── parse.test.ts
│   │           └── fixtures/     # saved pages, never fetched live in tests
│   │
│   ├── net/                      # ── THE ONLY PLACE fetch() IS CALLED ──
│   │   ├── client.ts             # request(): every call goes through here
│   │   ├── limiter.ts            # per-host token bucket + concurrency = 1
│   │   ├── backoff.ts            # 429 / 503 / Retry-After / circuit breaker
│   │   ├── cache.ts              # resolved-URL + page cache with TTLs
│   │   ├── headers.ts            # merge Source + adapter headers, one UA
│   │   ├── probe.ts              # 2-byte Range probe: status + content-type
│   │   └── budget.ts             # daily request counter per host
│   │
│   ├── chapters/                 # pure TS, no React, no RNTP
│   │   ├── fetchTag.ts           # 10-byte header, then one Range for the tag
│   │   ├── id3.ts                # CHAP / CTOC / TIT2 parser (v2.3 + v2.4)
│   │   ├── normalize.ts          # sort, dedupe, clamp, "Full track" fallback
│   │   └── __tests__/fixtures/   # real tag bytes saved as .bin
│   │
│   ├── player/
│   │   ├── setup.ts              # setupPlayer + updateOptions (capabilities)
│   │   ├── service.ts            # remote events: play, pause, duck, next/prev
│   │   ├── loadItem.ts           # probe → reset → add → seek to resume point
│   │   ├── resume.ts             # saves position every 15 s and on pause
│   │   └── useChapterNav.ts      # current chapter, next/previous chapter
│   │
│   ├── store/
│   │   ├── sources.ts            # AsyncStorage; cookies go to SecureStore
│   │   ├── library.ts
│   │   └── settings.ts
│   │
│   ├── components/
│   │   ├── Scrubber.tsx          # seeks on release only
│   │   ├── ChapterList.tsx       # FlashList
│   │   └── ErrorBanner.tsx       # maps net errors to plain messages
│   │
│   ├── errors.ts                 # typed errors: Forbidden, Throttled, Expired…
│   └── types.ts                  # Source, Item, Chapter
│
├── index.js                      # registers RNTP service, then expo-router/entry
├── app.json                      # UIBackgroundModes: ["audio"], bundle ID
├── eas.json                      # development / preview / production
├── jest.config.js
├── tsconfig.json                 # strict: true
└── package.json                  # "main": "index.js", pinned RNTP version
```

`index.js` is the one file that's easy to get wrong. RNTP's service must be registered before expo-router mounts:

```js
import TrackPlayer from 'react-native-track-player';
import 'expo-router/entry';

TrackPlayer.registerPlaybackService(() => require('./src/player/service'));
```

Three rules are enforced by structure, not discipline:

1. **Adapters never call `fetch`.** They receive a `net` object and use `net.get()`, so every limit in the etiquette section applies automatically. Add an ESLint `no-restricted-globals` rule for `fetch` everywhere outside `src/net/`.
2. **Screens never call adapters directly.** They go through `store/library.ts`, which caches resolved items.
3. **`chapters/` imports nothing from React or RNTP**, so it runs in Jest against saved bytes.

## Site adapter module

The website is left undecided on purpose. An adapter is a folder that implements one interface and declares its own limits; the app ships with only `generic` (direct MP3 links) until you add one.

```ts
// src/adapters/types.ts
export interface AdapterPolicy {
  minIntervalMs: number;     // gap between requests to this host
  maxConcurrent: 1;          // fixed at 1, not configurable
  dailyBudget: number;       // max metadata requests per day
  pageCacheTtlMs: number;    // how long a resolved page stays fresh
}

export interface ResolvedItem {
  title: string;
  mediaUrl: string;
  chapters?: Chapter[];      // if the site lists them, skip the ID3 fetch
  expiresAt?: number;        // for signed URLs
}

export interface SiteAdapter {
  id: string;
  matches(url: string): boolean;
  policy: Partial<AdapterPolicy>;   // merged with defaults; can only be stricter
  resolve(pageUrl: string, ctx: { net: NetClient; source: Source }): Promise<ResolvedItem>;
  headers?(source: Source): Record<string, string>;
  needsWebLogin?: boolean;
}
```

```ts
// src/adapters/registry.ts
import generic from './generic';
// import mysite from './mysite';
const adapters: SiteAdapter[] = [/* mysite, */ generic];
export const adapterFor = (url: string) => adapters.find(a => a.matches(url))!;
```

Adding a site, once decided:

1. Copy `_template/` to `src/adapters/<site>/`.
2. Save one or two real pages into `__tests__/fixtures/` by hand from your browser.
3. Write `parse.ts` against the fixtures until `parse.test.ts` passes. No live requests during development of the parser.
4. Set `policy.ts` from the site's terms or published limits, if any; otherwise keep the defaults.
5. Register it in `registry.ts` above `generic`.

What `resolve()` may do: one page request (through `ctx.net`), optionally one follow-up JSON request. Anything more means the design is wrong for that site. When the site changes its layout, only `parse.ts` and its fixtures change.

Before picking a site, check that its terms allow personal streaming and that the content is something you have the right to access. If a site needs a sign-in, use your own account through the WebView; don't add code that gets around its bot checks or access controls.

## Network etiquette

The app should be indistinguishable in load from one person listening in a browser: one connection per host, a few metadata requests per item, and an immediate stop when the server says slow down. Servers rate-limit and ban on bursts, parallel connections, retry storms and repeated identical requests, so each rule below removes one of those.

### Default limits (in `src/net/`, adapters can only tighten them)

| Rule | Default | Enforced in |
| --- | --- | --- |
| Concurrent requests per host | 1 | `limiter.ts` |
| Gap between metadata requests, same host | 2 s minimum, plus 0–500 ms jitter | `limiter.ts` |
| Metadata requests per item load | ≤ 4 (page, probe, ID3 header, ID3 tag) | `client.ts` counter |
| Daily metadata budget per host | 200, then refuse with a clear message | `budget.ts` |
| Resolved page / URL cache | 6 h, or until `expiresAt` | `cache.ts` |
| Chapter cache | Forever, keyed by URL + content length | `store/library.ts` |
| Audio streams open at once | 1, across the whole app | `loadItem.ts` |
| Seeks | On scrubber release only, ≤ 1 per second | `Scrubber.tsx` |
| Prefetch of next item | Never | — |
| Background polling | Never | — |

### Response handling

| Response | Action |
| --- | --- |
| 200 / 206 | Continue. Reset the host's failure count. |
| 304 | Use the cached copy. Send `If-None-Match` / `If-Modified-Since` when you have them. |
| 401 / 403 | Stop. No retry. Show "Access denied" and, if the adapter uses a sign-in, offer to sign in again. |
| 404 / 410 | Stop. Mark the item as gone. |
| 429 | Honor `Retry-After` exactly. Without it: wait 30 s, then 60 s, then 120 s, then stop and open the circuit breaker. |
| 500 / 502 / 503 / 504 | One retry after 5 s (or `Retry-After`). A second failure opens the circuit breaker. |
| Timeout / network error | One retry after 3 s, only if NetInfo says the network is up. |
| Non-audio content type on a media URL | Stop. Usually a captive portal or an error page. |

**Circuit breaker:** after the failures above, the host is blocked inside the app for 15 minutes. The UI shows the time remaining. Nothing, including the user tapping play again, sends a request to that host until it closes. This is the most important single rule for avoiding a ban, because a person mashing retry is exactly what a bot looks like.

### Request hygiene

- **One stable User-Agent per source.** Use a real, honest UA string and keep it constant. Never rotate UAs, IPs or proxies; that is evasion, and it's also what gets ranges of addresses banned.
- **Cancel before you start.** Track switches call `TrackPlayer.reset()` first, and `client.ts` aborts in-flight metadata requests with an `AbortController`.
- **Fetch exactly what you need.** The ID3 tag is read with a 10-byte Range request followed by one Range request of the exact tag size, not a fixed 256 KB guess.
- **No duplicate requests.** `client.ts` deduplicates identical in-flight GETs, so two screens asking for the same page share one request.
- **Jitter on wake.** When the app returns to the foreground or the network comes back, wait a random 1–3 s before any retry, so a reconnect doesn't fire a burst.
- **Probe, don't hammer.** Before handing a URL to RNTP, `probe.ts` sends one `Range: bytes=0-1` request. AVPlayer hides status codes, so this is the only way to know about a 403 or 429 before playback starts, and it stops RNTP from retrying a dead URL on its own.
- **Re-resolve, don't retry.** An expired signed URL goes back through the adapter's `resolve()` once. It is not retried as-is.
- **Respect the site's rules.** Read its terms and `robots.txt` when you write the adapter, and set `policy.ts` to match anything they state.

### Settings exposed to the user

- Stream on cellular (off by default).
- Daily request budget per source (can lower, not raise above 200 without editing code).
- "Clear cookies" and "Reset circuit breakers" (the second one asks for confirmation).

## Chapters

Chapters come from the MP3's ID3v2 tag at the start of the file, read with two small Range requests and parsed in TypeScript. If a site lists chapters on its page, the adapter returns them and this step is skipped.

1. **Header:** `Range: bytes=0-9`. Check for `ID3`, read the version (byte 3) and the tag size from bytes 6–9 as a syncsafe integer (7 bits per byte). No `ID3` → no chapters.
2. **Tag:** `Range: bytes=10-<10+size-1>`. One request for exactly the tag.
3. **Frames:** walk the frames. Frame sizes are syncsafe in v2.4 and plain 32-bit integers in v2.3. Skip everything except `CHAP` and `CTOC`.
4. **CHAP:** null-terminated element ID, then start ms, end ms, start offset, end offset (4 bytes each), then sub-frames. Read `TIT2` for the title.
5. **Text encodings:** byte 0 of `TIT2` is 0 (Latin-1), 1 (UTF-16 with BOM), 2 (UTF-16BE) or 3 (UTF-8). Handle all four.
6. **Normalize:** sort by start, dedupe equal starts, clamp to duration, drop zero-length chapters. Empty result → one "Full track" chapter.

Cache the result per item permanently, so a file's tag is fetched once in its lifetime. Before writing the parser, check whether the current `music-metadata` release parses `CHAP` and runs in React Native; use it if so. Tests run against real tag bytes saved in `chapters/__tests__/fixtures/`, including one v2.3 file, one v2.4 file, and one with no tag.

## Playback

RNTP streams the MP3 progressively with the source's headers; the app adds background audio, lock-screen controls, chapter navigation and resume.

- **Background audio:** `"UIBackgroundModes": ["audio"]` in `app.json` → `expo.ios.infoPlist`. Dev build only.
- **Loading (`loadItem.ts`):** probe → `TrackPlayer.reset()` → `add({ url, headers, title, artist })` → `seekTo(resumeSec)` → `play()`. Headers include `Referer`, `User-Agent` and, if needed, `Cookie` as a plain header.
- **Lock screen:** capabilities Play, Pause, SeekTo, SkipToNext, SkipToPrevious, JumpForward, JumpBackward (30 s / 15 s). Next/previous move between chapters, since there's one file per item.
- **Duration:** read from `useProgress()` or `getProgress()`, not from `PlaybackState`. Enable the scrubber once duration is above 0. RNTP fills the Now Playing duration itself.
- **Remote events (`service.ts`):** `RemotePlay`, `RemotePause`, `RemoteNext`, `RemotePrevious`, `RemoteSeek`, `RemoteJumpForward`, `RemoteJumpBackward`, `RemoteDuck`, `PlaybackError`.
- **Interruptions:** on `RemoteDuck` with `paused: true`, pause; on resume, only continue if the user was playing and `permanent` is false. iOS already pauses on headphone unplug, so never auto-resume after a route change.
- **Resume:** save position every 15 s and on pause/background to AsyncStorage, keyed by item ID.
- **Seeking:** scrubber seeks on release only, clamped to `duration - 1`.

## Errors and edge cases

HTTP responses are handled by the table in Network etiquette; this section covers everything else. Every failure maps to a typed error in `src/errors.ts` and a plain message in `ErrorBanner.tsx`.

| Area | Case | Handling |
| --- | --- | --- |
| Network | Wi-Fi ↔ cellular handoff | On `PlaybackError`, wait for NetInfo, re-probe once, resume from saved position |
| Network | Airplane mode | Pause, show Retry; no automatic retries while offline |
| Network | Cellular off in settings | Refuse to start; explain why |
| Network | Captive portal | Probe sees `text/html` → "Sign in to this Wi-Fi network first" |
| Playback | Duration 0 or wrong | Scrubber disabled until duration > 0 |
| Playback | Seek near end of file | Clamp to `duration - 1` |
| Playback | Phone call, Siri, alarm | `RemoteDuck`; no auto-resume if `permanent` |
| Playback | Headphones unplugged | Stay paused |
| Playback | Backgrounded for a long time | Test 10+ minutes on a real device |
| Data | No ID3 tag / no `CHAP` | One "Full track" chapter |
| Data | Malformed tag | Catch, log, fall back; never crash |
| Data | Overlapping or duplicate starts | Sort, dedupe |
| Data | Chapters past duration | Clamp |
| Data | 50+ chapters | FlashList |
| Adapter | Page layout changed | `parse.ts` throws `ParseError` → "This site changed; adapter needs an update". No retry. |
| Adapter | Sign-in expired | 401/403 → offer the WebView sign-in once; never loop |
| Adapter | Cookie on a different CDN host | Test early; send the `Cookie` header only to hosts the adapter lists |

## Build and sideload

The free Apple ID path costs nothing but expires every 7 days; the paid account ($99/year) gives ad hoc builds valid about a year.

|  | Free Apple ID | Paid developer account |
| --- | --- | --- |
| Cost | $0 | $99/year |
| Build | `npx expo prebuild -p ios`, open `ios/*.xcworkspace`, Run on device | `eas device:create`, then `eas build -p ios --profile preview` |
| Validity | 7 days | About 1 year |
| Limits | 3 apps, no push | 100 devices per type per year |
| Re-signing | Weekly via Xcode, Sideloadly or AltStore | Rarely |

Both need a unique bundle ID (for example `com.yourname.audioplayer`) and a real device; the simulator doesn't represent background audio. Every native dependency change needs a rebuild.

```json
{
  "build": {
    "development": { "developmentClient": true, "distribution": "internal" },
    "preview": { "distribution": "internal", "ios": { "simulator": false } },
    "production": { "autoIncrement": true }
  }
}
```

## Milestones

The network layer comes before any site adapter, so no request ever reaches a real site without the limits in place. The website decision is only needed at M5.

1. **M1 — Player shell.** Dev build on device, RNTP plays a hardcoded public-domain MP3, background audio and lock screen work. Confirm RNTP on the New Architecture.
2. **M2 — Network layer.** `src/net/` complete: limiter, backoff, circuit breaker, cache, budget, probe. Unit tests with a mocked fetch that returns 429/503/403 sequences.
3. **M3 — Chapters.** ID3 parser passing fixture tests; chapter list, tap-to-seek, next/previous chapter on the lock screen.
4. **M4 — Library and generic adapter.** Paste a direct MP3 URL, store it, resume position, error banner for every case in the errors table.
5. **M5 — First site adapter.** Decide the site, save fixtures, write `parse.ts` and `policy.ts`, register it. First live requests happen here, behind M2's limits.
6. **M6 — Hardening.** Real-device pass: handoffs, interruptions, 10-minute background test, re-sign routine.

## Non-goals and risks

The app stays a single-listener player: no downloading, crawling or redistribution.

**Non-goals**

- No bulk or offline downloading, and no prefetching of the next item.
- No automated crawling, background polling or scheduled requests.
- No IP, proxy or User-Agent rotation.
- No bypassing paywalls, bot checks or access controls.
- No redistribution of content or the app.

**Risks**

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| Site changes its page layout | High | Isolated `parse.ts` + fixtures; fail soft with a clear message |
| RNTP breaks on New Architecture or header handling changes | Medium | Pin the version; verify in M1 on device |
| Malformed or unusual ID3 tags | Medium | Fixture tests, try/catch, "Full track" fallback |
| Throttling or a ban from the site | Low with M2 limits | Circuit breaker, daily budget, single connection, cache |
| Signed URLs or sign-ins expire mid-listen | Medium | Re-resolve once on 403; WebView sign-in once, never looped |
| 7-day re-sign on free account | Certain | AltStore or Sideloadly auto-refresh, or the paid account |
