# CLAUDE.md — Onsei (personal iOS audio streaming player)

`onsei.md` is the product spec. This file is the **build contract**: the rules you must never break, the decisions already made, and the step-by-step implementation plan. If this file and `onsei.md` disagree, this file wins (it resolves the spec's gaps and conflicts; see "Decisions log").

---

## 0. Read this first: the non-negotiable rules

These exist so the app never behaves like a crawler and never gets the user's IP throttled or banned. Breaking any of them is a bug, even if a feature "works".

1. **`fetch` / `XMLHttpRequest` is called only in `src/net/client.ts`.** Every other file uses the `NetClient` passed to it. ESLint enforces this (step 2.1). Never add axios, ky, or any other HTTP library.
2. **Nothing sends a request to a host whose circuit breaker is open.** Not the user tapping play, not a retry, not a probe, not the WebView sign-in, not RNTP. `loadItem.ts` checks the breaker before touching the queue.
3. **One request at a time per host, ≥ 2 s apart (+0–500 ms jitter), measured from the end of the previous one.** Retries go through the same limiter; they do not jump the queue.
4. **Never retry 401, 403, 404, 410, or a parse error.** Never loop a sign-in. Never retry a 429 faster than `Retry-After` says.
5. **Breaker, backoff and daily-budget state is persisted** (AsyncStorage) so killing and relaunching the app does not reset them.
6. **One audio stream app-wide. No prefetch, no background polling, no scheduled requests, no bulk download.**
7. **One fixed, honest User-Agent per source.** No UA / IP / proxy rotation, no headless-browser tricks, no bot-check or paywall bypass. If a site blocks the app, the answer is "don't support that site", not a workaround.
8. **Claude Code itself never makes live requests to a target site** while developing: no `curl`, no WebFetch, no scripts that hit it. Adapter parsers are written against fixtures the user saves by hand from their browser. Tests can never reach the network (step 2.9 makes unmocked `fetch` throw).
9. **The site is `japaneseasmr.com` (chosen 2026-12-08). It sits behind a Cloudflare bot check, which the user passes themselves in the in-app browser.** Never solve, skip or automate the check, never copy its clearance cookie (`cf_clearance`) into native requests or RNTP, never use a headless browser or a "cloudscraper"-style library. If a request from `src/net/` to the site gets a challenge page or 403, that is a stop, not something to work around.

If a task seems to require breaking one of these, stop and ask the user instead.

---

## Status (2026-12-10)

- **Since the first device run:** fixed the relaunch crash (D40), chapters from the site's track-list table, mini player above the tabs, mosaic censor (D41), comments (D42), offline saved pages (D43), 25 min audio buffer + buffered bar (D44), compact page cache (D45), description + Library → item screen (D46), sleep timer, Library progress, error boundary (D47), cover fix + gallery + RJ/circle/CV + image retry + app icon (D48), site hidden after the check (D49), clickable circle/CV/tags (D50), menu limited to listings + page size guard (D51), tag stacking + track N/M (D52), unreadable saved pages dropped (D53), no site ads or pop-ups: all URLs through the guard, frames site-only, pop-ups cancelled, no link preview, check screen default-covered (D54). Next pages of a list no longer come from a copy older than page 1 (D56). All of this is in the IPA built 2026-12-10 (run 48564415335; D54 and earlier also in run 48517150576). On device (2026-12-10): the Cloudflare check appears and completes with the site-only frame rule, and no ads seen so far.
- **In the IPA built 2026-12-11 (run 48845848278), not yet tried on device:** audio link never taken from a video ad above the player (D57); fresh Cloudflare check on every open + Reload (D58); headphone play/pause resumes (D59); voice actors on the lock screen (D60); playlists (D61); hardening (D62).
- **In the IPA built 2026-12-12 (run 48981072058), not yet tried on device:** favourites (D63), taste points + "Based on your taste" + dimming finished works (D64), sort rows with app-built addresses + 5-tag cap + 作品を検索 (D65), Browse tab button goes home (D66); older library works learned from saved pages. `npm run check` green.
- **IPAs built 2026-12-13, not yet tried on device:** `Onsei-v1-titles-75pct` (run 49119920919, branch `ipa/v1-titles` = d1679cb + workflow label: D67–D69) and `Onsei-v2-stats-swipe-haptics` (run 49119916893, master c571e74: D67–D73). Then `Onsei-v3-stats-old-works` (run 49128285223, master a7b7955: D67–D74, not yet tried on device). Then `Onsei-v4-miniplayer-fix` (run 49130949718, master 763d14b: D67–D75, not yet tried on device). Was: mini player on pushed screens (D67), long-press for full titles (D68), finished = past 75 % (D69), listening stats (D70), mini player swipe for tracks (D71), haptics via new native module `expo-haptics` (D72; next IPA must include it). `npm run check` green.
- **IPA built 2026-12-18, not yet tried on device:** `Onsei-v5-redesign` (run 50331939659, master 6860b51: D67–D78, includes the native module `expo-symbols`). Check on the phone first: glow strength, drag-down to close the player vs the scrubber, long-press on a track name in the track sheet, real playback.
- **IPA built 2026-12-18, not yet tried on device:** `Onsei-v6-one-player` (run 50350962364, master e3f011c): D79-D80 (pure black + glass, one player panel with swipes, works zoom open). Check on the phone first: swipes against the scrubber and the track list, the glass bars, the zoom and back.
- **Builds:** the user installs **Release** IPAs (no dev network log, which is Debug-only). Don't ask them to read the network log.

- **Done in code, verified on Windows** (`npm run check` green, 164 tests; iOS IPA builds on GitHub Actions): M2 network layer, M3 parser + chapter UI, M4 library + generic adapter + screens, M1 player code (setup, service, `index.js`, `app.json`), and M5 in code: parsers, HLS playback (D33), WebView bridge + `siteNet` + Cloudflare-check overlay (`src/site/`), tabs (Browse / Library / Settings), item screen, thumbnail censor.
- **Not yet verified on a device:** everything in M1's and M4's "Done when" lists that needs an iPhone (background audio, lock screen, interruptions, RNTP 4.1.2 on the New Architecture with RN 0.88). Needs a dev build: see M1.6.
- **Left for M5:** 5.0a terms/robots check (user, in their browser), a new dev build (5.1 added native modules: `react-native-webview`, `expo-image`, slider), and the 5.7 live device test. M6 is device-only and not started.
- **Device questions to answer in 5.7:** does AVPlayer send the `Referer` on every HLS segment; does the hidden 1×1 WebView keep working in the background of the app; does lock-screen artwork load (RNTP fetches it without the Referer).
- Bundle ID in `app.json` is still the placeholder `com.yourname.onsei`.

---

## 1. Project facts

| Item | Value |
| --- | --- |
| App | Personal, sideloaded iOS player for long single-file MP3s with ID3v2 `CHAP` chapters |
| Repo root | This folder (`onsei/`). The Expo app is scaffolded **here**, not in a subfolder. `onsei.md` stays as the spec. |
| Language | TypeScript, `strict: true`, no `any` in `src/net/` or `src/chapters/` |
| Package manager | npm (commit `package-lock.json`) |
| Framework | Expo SDK — latest stable at scaffold time, then **pinned**. No SDK upgrade mid-project without redoing M1 checks. |
| Audio | `react-native-track-player` v4, exact version pinned (no `^`) |
| Dev machine | Windows. JS, tests and lint run here. iOS binaries need macOS or EAS (see M1.6). |
| Bundle ID | `com.<yourname>.onsei` — ask the user for `<yourname>` at M1 |
| Storage key prefix | `onsei:` for every AsyncStorage key; `onsei.` for SecureStore keys |

### Commands (once scaffolded)

```
npm run typecheck     # tsc --noEmit
npm run lint          # eslint . (includes the network-boundary rules)
npm test              # jest (no network, no device)
npm run check         # typecheck + lint + test — run before saying any step is done
npx expo start --dev-client
python scripts/make_fixtures.py   # regenerate ID3 fixtures (pip install mutagen)
```

### Working rules for Claude

- Work milestone by milestone, step by step, in the order below. Do not start M(n+1) until M(n)'s "Done when" list passes.
- After each step: `npm run check` must pass. Report failures honestly with output.
- Prefer small files that match the directory tree in `onsei.md`. Do not add folders or libraries not listed there without asking.
- Tests for `src/net/` and `src/chapters/` are written **with** the code, not after.
- Initialise git at step 1.1 and commit at the end of each step (conventional commit messages).

---

## 2. Rate-limiting design (exact behaviour)

This is the reference for M2. Every number here is a default in `src/net/defaults.ts`; adapters can only make them stricter.

### 2.1 Defaults

```ts
// src/net/defaults.ts
export const DEFAULT_POLICY = {
  minIntervalMs: 2000,        // gap after previous request to same host finishes
  jitterMs: 500,              // + uniform random 0..500
  maxConcurrent: 1,           // literal type 1, not configurable
  dailyBudget: 200,           // requests per host per local calendar day
  pageCacheTtlMs: 6 * 3600_000,
} as const;

export const REQUEST_TIMEOUT_MS = 15_000;
export const MAX_REQUESTS_PER_ITEM_LOAD = 4;   // first attempts; see 2.4
export const MAX_ATTEMPTS_PER_ITEM_LOAD = 7;   // hard ceiling incl. retries
export const BREAKER_OPEN_MS = 15 * 60_000;
export const BACKOFF_429_MS = [30_000, 60_000, 120_000]; // then breaker
export const RETRY_5XX_MS = 5_000;             // one retry, then breaker
export const RETRY_NETWORK_MS = 3_000;         // one retry, only if online
export const MAX_RETRY_AFTER_WAIT_MS = 5 * 60_000; // longer → open breaker instead of waiting
export const WAKE_JITTER_MS = [1000, 3000];    // after foreground / network return
export const MAX_ID3_TAG_BYTES = 4 * 1024 * 1024;
export const BUDGET_WARN_FRACTION = 0.8;
export const MIN_USER_BUDGET = 20;
export const PAGE_CACHE_MAX_ENTRIES = 400;     // LRU (was 200; D45)
export const SEEK_MIN_INTERVAL_MS = 1000;
```

**Policy merge (`mergePolicy(adapter.policy)`):** `minIntervalMs = max`, `jitterMs = max`, `dailyBudget = min`, `pageCacheTtlMs = max`, `maxConcurrent = 1`. The user's settings can lower `dailyBudget` (not below 20, never above the merged value). A unit test asserts every registered adapter's merged policy is ≥ defaults in strictness.

### 2.2 Request pipeline (`client.ts → request()`)

Every request goes through these stages in this order. Each stage can reject with a typed error from `src/errors.ts`; a rejected request **is not sent**.

1. **Normalize** — host key = `new URL(url).hostname.toLowerCase()`. Dedupe key = `method + url + Range header`.
2. **Dedupe** — if an identical GET is in flight, return the same promise.
3. **Cache** — if a fresh cache entry exists (TTL not passed, `expiresAt` not passed), return it. Zero network.
4. **Connectivity** — NetInfo offline → `OfflineError`. On cellular with "Stream on cellular" off → `CellularDisabledError`.
5. **Breaker** — host breaker open → `CircuitOpenError { reopensAt }`.
6. **Budget** — today's count for host ≥ limit → `BudgetExceededError { resetsAt }`. ≥ 80% → emit a warning event for the UI (request still proceeds).
7. **Item-load counter** — if the caller passed a `LoadSession`, check its counters (2.4) → `TooManyRequestsForItemError`.
8. **Limiter** — wait for the host's serial queue slot and the min interval + jitter. Abortable.
9. **Re-check breaker** (it may have opened while waiting in the queue).
10. **Send** — add headers (2.6), conditional headers if cached validators exist, `AbortController` with 15 s timeout. **Increment budget before sending** (a sent request counts even if it fails).
11. **Classify response** (2.3) → success, retry (back to stage 5 after waiting), or terminal error.
12. **Record** — update backoff/breaker state, persist, write to the dev network log, store in cache if cacheable.

### 2.3 Response handling

| Response | Action | Breaker effect |
| --- | --- | --- |
| 200 / 206 | Success. Reset host's consecutive-failure and 429 counters. | none |
| 200 to a request that sent `Range` | Server ignores Range: **abort the body immediately** after headers (never download a whole MP3). Treat as "no range support": skip chapters → "Full track". Still playable. | none |
| 304 | Use cached copy, refresh its TTL. | none |
| 401 / 403 | `ForbiddenError`. No retry. If adapter `needsWebLogin`, UI offers sign-in **once per item load**. | none |
| 404 / 410 | `GoneError`. Mark item gone in library. No retry. | none |
| 429 | Wait `Retry-After` exactly (seconds or HTTP-date). Without it: 30 s, 60 s, 120 s for the 1st/2nd/3rd consecutive 429. The **4th consecutive 429 opens the breaker**. If `Retry-After` > 5 min, open the breaker for `max(15 min, Retry-After)` instead of waiting. | after 4th, or long Retry-After |
| 500 / 502 / 503 / 504 | One retry after 5 s (or `Retry-After` if present and ≤ 5 min). Second failure opens breaker. | after 2nd |
| Timeout / network error | One retry after 3 s, only if NetInfo says online. Second failure → `NetworkError`, no breaker. | none |
| Non-audio `Content-Type` on a media probe | `NotAudioError` (captive portal / error page). No retry. | none |
| Any other 4xx | `HttpError`. No retry. | none |

The 429 counter and 5xx counter are **per host, persisted**, and reset only on a 2xx/304.

**Circuit breaker** (`backoff.ts`): state per host `{ openUntil: number }` persisted at `onsei:net:breaker`. While open, stage 5 rejects everything for that host. The UI shows a live countdown. "Reset circuit breakers" in Settings asks for confirmation, clears breaker + backoff counters, but **not** the budget, and the next request still waits for wake jitter (1–3 s).

**Waiting for a retry:** retries wait in the background; the UI shows "Server asked to slow down — retrying in 0:42" with a Cancel button. Cancel aborts the load but does **not** clear the backoff counters.

### 2.4 Per-item load limits

A `LoadSession` is created by `store/library.ts` for each "open/play this item" action and passed through to every request.

| Request | Count |
| --- | --- |
| Page (adapter) | 1 |
| Optional JSON follow-up (adapter) | 1 |
| Media probe = ID3 header (merged, see 2.5) | 1 |
| ID3 tag body | 1 (skipped if chapters cached or adapter returned them) |

- First attempts ≤ 4 (`MAX_REQUESTS_PER_ITEM_LOAD`). An adapter that wants both a page and a JSON request still fits because the probe and ID3 header are one request.
- Retries allowed by 2.3 are extra, but total attempts ≤ 7 (`MAX_ATTEMPTS_PER_ITEM_LOAD`).
- Expired signed URL (403 on the probe of a URL with `expiresAt`): re-run `resolve()` **once**, bypassing the cache for that page. A second 403 is terminal.
- Starting a new load aborts the previous session's in-flight requests (`AbortController`) before anything else.

### 2.5 Media probe = ID3 header (one request)

`probe.ts` sends `GET mediaUrl` with `Range: bytes=0-9` and the source headers. From that one response it gets:

- status (403/404/429 before playback starts — AVPlayer hides these),
- `Content-Type` (must be `audio/*` or `application/octet-stream`; otherwise `NotAudioError`),
- total length from `Content-Range` (used in the chapter cache key),
- the 10-byte ID3 header (`ID3`, version, syncsafe size) → passed to `chapters/fetchTag.ts`.

If the tag size > 4 MB, skip chapters ("Full track") instead of downloading it.

### 2.6 Headers (`headers.ts`)

- Default UA: `Onsei/<app version> (iOS; personal audio player)`. A source may store one fixed custom UA string; it is never changed automatically.
- The **same** UA, `Referer` and (if any) `Cookie` are passed to RNTP so the native stream looks like the same client.
- `Cookie` is attached only to hosts in the adapter's `cookieHosts` list (default: the source's base host). Never to other hosts.
- No other fingerprint headers are invented.

### 2.7 Caches

| Cache | Storage | Key | Lifetime |
| --- | --- | --- | --- |
| Resolved item / page | memory + AsyncStorage `onsei:net:cache`, LRU 200 | page URL | `pageCacheTtlMs` or `expiresAt`, whichever is sooner |
| Validators (ETag, Last-Modified) | same entry | — | used only on revalidation after TTL |
| Chapters | AsyncStorage via `store/library.ts` | `mediaUrl (without query) + total length` | forever |

Errors are never cached, except 404/410 which mark the library item as gone.

### 2.8 Budget (`budget.ts`)

- Per host, persisted at `onsei:net:budget` as `{ [host]: { day: 'YYYY-MM-DD', count } }`; resets at local midnight.
- Counts **every request sent** through `client.ts`: retries, probes, ID3 reads and 304s included. Cache hits do not count.
- Limit = `min(merged policy, user setting)`. On hit: `BudgetExceededError` with the reset time, shown in the banner.

### 2.9 Things outside `src/net/` that still touch the network

| Thing | Precaution |
| --- | --- |
| AVPlayer audio stream (RNTP) | Only started by `loadItem.ts`, only after a successful probe, only if breaker closed. `TrackPlayer.reset()` before every `add`. One item in the queue, ever. |
| Seeks (AVPlayer issues a Range request per seek) | All seek sources — scrubber, chapter tap, next/prev chapter, jump ±, lock-screen `RemoteSeek` — go through one `guardedSeek()` in `src/player/seek.ts`: ≤ 1 per second, trailing call wins. Scrubber seeks on release only. |
| `PlaybackError` from RNTP | Never auto-reload in a loop. Only the Wi-Fi↔cellular handoff case: wait for NetInfo online + wake jitter, re-probe **once**, reload at saved position. Otherwise show the error. |
| Site WebView (M5) | Pages are fetched **by the WebView** (the browser that passed Cloudflare), wrapped as the `fetch` of a second `NetClient`, so the limiter, budget, breaker and log all apply. One page per user action (open a menu entry, scroll to the end, open an item, search); no prefetch, no crawling. A Cloudflare challenge is never handled in code: the WebView is shown and the user solves it. Top-frame navigation only to the site + `challenges.cloudflare.com`; no pop-ups; no app-scheme links; media needs a user tap. |
| Thumbnails | `expo-image` with disk cache, `Referer` set. Only rows on screen load (FlashList); nothing is prefetched. Not counted in the page budget (a browser loads them the same way), but every listing page is. |
| App foreground / network regained | Wait 1–3 s random before any pending retry. Nothing is fetched just because the app woke up. |

### 2.10 Dev network log

`src/net/log.ts`: in-memory ring buffer (last 200 requests: time, host, method, Range, status, ms, retry/attempt #, item session id). Shown in Settings → "Network log" in dev builds only. Used to verify limits on a real device in M5/M6. No request/response bodies, no cookies logged.

---

## 3. Implementation plan

Each step lists what to build and how to know it's done. Do them in order.

### M1 — Player shell (no network at all)

Goal: dev build on a real iPhone plays audio in the background with lock-screen controls. **M1 makes zero network requests**: the test MP3 is bundled.

1.1 `git init`. Scaffold Expo (TypeScript template) into this folder without touching `onsei.md` / `CLAUDE.md`. Add `.gitignore` (`node_modules`, `ios/`, `android/`, `.expo/`, `*.ipa`).
1.2 Install exactly: `react-native-track-player` (pinned v4.x), `expo-router`, `expo-dev-client`, `@react-native-async-storage/async-storage`, `expo-secure-store`, `@react-native-community/netinfo`, `@shopify/flash-list`. Dev: `jest`, `jest-expo`, `@types/jest`, ESLint + `@typescript-eslint`. (WebView and cookies are installed at M5 only if the chosen site needs sign-in.)
1.3 `package.json`: `"main": "index.js"`; scripts from §1. `tsconfig.json` strict. `index.js` exactly as in `onsei.md` (register playback service, then `expo-router/entry`).
1.4 `app.json`: name `Onsei`, slug `onsei`, `ios.bundleIdentifier`, `ios.infoPlist.UIBackgroundModes: ["audio"]`, new architecture enabled (SDK default).
1.5 `src/player/setup.ts` (`setupPlayer` once, `updateOptions` with capabilities from spec, jump 30 s / 15 s), `src/player/service.ts` (remote events; duck handling per spec; no auto-resume after route change). `app/_layout.tsx` calls `setupPlayer()` once. A temporary screen plays a bundled public-domain clip from `assets/test/` (generate a short silent/tone MP3 locally with ffmpeg — don't download one).
1.6 Build to device. Windows can't run Xcode, so one of:
   - **Paid Apple account:** `eas device:create`, `eas build -p ios --profile development`. Works entirely from Windows. **(default if the user has the account)**
   - **Free Apple ID:** needs a Mac (own/borrowed) for `npx expo prebuild -p ios` + Xcode run, re-signed weekly (Sideloadly works from Windows for re-signing an existing `.ipa`).
   Ask the user which they have before this step.
1.7 Verify RNTP works on the New Architecture with the pinned version. If not, find the newest RNTP version that does and pin it; record the result in the Decisions log.

**Done when:** on device — plays, keeps playing locked for 5+ min, lock-screen play/pause/jump work, phone call pauses and doesn't auto-resume when `permanent`, headphone unplug stays paused. `npm run check` passes.

### M2 — Network layer (the rate-limit core)

Goal: `src/net/` complete and fully unit-tested with a mocked `fetch` and fake timers. Still no live requests anywhere.

2.1 **ESLint boundaries** (`eslint.config.js`):
   - `no-restricted-globals`: `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` — error everywhere except `src/net/client.ts`.
   - `no-restricted-imports`: `axios`, `ky`, `node-fetch`, `cross-fetch`, `superagent` — everywhere.
   - `no-restricted-imports` of `src/adapters/*` from `app/**` (screens go through the store).
   - `no-restricted-imports` of `react`, `react-native`, `react-native-track-player` from `src/chapters/**` and `src/net/**`.
   - `no-restricted-syntax` for `TrackPlayer.add|load|setQueue|reset|seekTo` outside `src/player/loadItem.ts` and `src/player/seek.ts`.
   Add a test file that intentionally violates each rule and assert `eslint` reports it (or a lint fixture checked in CI script).
2.2 `src/errors.ts`: `OfflineError`, `CellularDisabledError`, `CircuitOpenError{host, reopensAt}`, `BudgetExceededError{host, resetsAt}`, `TooManyRequestsForItemError`, `ThrottledError{retryAt}`, `ForbiddenError`, `GoneError`, `ServerError`, `NetworkError`, `NotAudioError`, `HttpError{status}`, `ParseError`, `AbortedError`. All extend `AppError` with a `kind` discriminator.
2.3 `src/net/defaults.ts` + `policy.ts` (`mergePolicy`, `effectiveBudget`).
2.4 `src/net/persist.ts`: tiny typed wrapper over AsyncStorage with in-memory mirror, write-through, load once at startup (`await net.init()` in `_layout.tsx` before any request is allowed; requests before init wait for it).
2.5 `limiter.ts`: per-host promise-chain queue. `schedule(host, policy, signal)` resolves when `now ≥ lastFinishedAt + minInterval + jitter` and no other request to that host is running. Abort removes the waiter without affecting others. Inject `now()` and `random()` for tests.
2.6 `backoff.ts`: per-host counters + breaker per §2.3, `parseRetryAfter()` (seconds and HTTP-date), persisted.
2.7 `budget.ts` per §2.8. `cache.ts` per §2.7 (LRU, TTL, `expiresAt`, validators). `headers.ts` per §2.6. `log.ts` per §2.10.
2.8 `client.ts`: `createNetClient(deps)` implementing the §2.2 pipeline, with `get(url, { headers, range, session, signal, cache })`. Dependencies (fetch, netinfo, clock, random, storage) injected so tests control them. `LoadSession` type with counters and its own `AbortController`. `probe.ts` per §2.5. Wake-jitter hook listening to `AppState` + NetInfo.
2.9 **Jest setup** (`jest.setup.ts`): replace global `fetch` with a function that throws `"Live network access in tests is forbidden"`. Tests pass their own mock into `createNetClient`.
2.10 **Required tests** (all with fake timers):
   - Two requests same host → second starts ≥ 2000 ms after first ends; jitter within 0–500.
   - Different hosts run independently; same host never has 2 in flight.
   - 5 parallel identical GETs → 1 fetch call.
   - Cache hit → 0 fetch calls; expired TTL → conditional request with `If-None-Match`; 304 → cached body.
   - 429 with `Retry-After: 10` → waits exactly 10 s. 429×4 without header → waits 30/60/120 s then `CircuitOpenError`, and a 5th call (even a "user retry") sends nothing.
   - `Retry-After: 3600` → breaker open 60 min, no waiting.
   - 503 → one retry at 5 s; 503 again → breaker.
   - 401/403/404/410 → exactly 1 fetch call.
   - Network error online → one retry at 3 s; offline → no request at all.
   - Budget: 200th request ok, 201st rejected without fetch; resets next local day; user limit 50 honored; retries count.
   - Item session: 5th first-attempt rejected; 8th attempt rejected.
   - Breaker and budget survive "restart" (new client from same storage).
   - Range request answered with 200 → body aborted, flagged no-range.
   - Abort session → in-flight aborted, queued waiters dropped, limiter still spaced for the next request.
   - Breaker opening while a request waits in the queue → that request is not sent.
   - `mergePolicy` can't loosen any default.

**Done when:** all tests above pass, coverage of `src/net/` ≥ 90 % lines, `npm run check` passes, and `grep -r "fetch(" src app` finds only `src/net/client.ts`.

### M3 — Chapters

3.1 First check whether the current `music-metadata` release parses `CHAP`/`CTOC` and runs in React Native/Hermes **from a `Uint8Array` you supply** (it must not do its own fetching). If yes, wrap it in `id3.ts`; if no, write the parser. Record the result in the Decisions log.
3.2 Fixtures: generate locally with ffmpeg (`-id3v2_version 3` and `4`, with an ffmetadata chapters file) — v2.3 with chapters, v2.4 with chapters, UTF-16 titles, a file with no tag, a truncated/malformed tag. Save only the tag bytes as `.bin` in `src/chapters/__tests__/fixtures/`. Add the generating script to `scripts/make-fixtures.*` so they're reproducible. No downloaded files.
3.3 `id3.ts`: per spec (syncsafe sizes v2.4, plain 32-bit v2.3, unsynchronisation flag, extended header skip, all 4 text encodings, CHAP + TIT2 sub-frame, CTOC order). Never throws past its boundary — returns `{ chapters: [], warning }` on malformed input.
3.4 `fetchTag.ts`: takes the 10-byte header from the probe, sends one `Range: bytes=10-<9+size>` via `net.get` with the item session. Skips if size > 4 MB or no `ID3`.
3.5 `normalize.ts`: sort, dedupe equal starts, clamp to duration, drop zero-length, empty → one "Full track".
3.6 `useChapterNav.ts`, `src/player/seek.ts` (`guardedSeek`, §2.9), `ChapterList.tsx` (FlashList, tap → `guardedSeek`), lock-screen next/prev → chapter jumps via `guardedSeek`.

**Done when:** fixture tests pass for every file in 3.2; tapping chapters 10× fast results in ≤ 1 seek/second (unit test on `guardedSeek` with fake timers); `npm run check` passes.

### M4 — Library + generic adapter (first real requests, direct MP3 only)

4.1 `src/types.ts` (`Source`, `Item`, `Chapter`), `src/adapters/types.ts` exactly as spec plus `cookieHosts?: string[]`.
4.2 `src/adapters/generic`: matches URLs whose path ends in `.mp3` (or the user marks as direct). `resolve()` makes **no** request — returns `{ title: filename, mediaUrl: url }`. The probe does the checking.
4.3 `registry.ts` (generic last) + policy-strictness test.
4.4 `store/settings.ts` (cellular off by default, per-source budget, both persisted), `store/sources.ts` (cookies only in SecureStore), `store/library.ts` (creates `LoadSession`, calls adapter via the net client, caches resolved items and chapters, marks gone items).
4.5 `src/player/loadItem.ts`: abort previous session → check breaker/cellular → (resolve) → probe → chapters (cache → adapter → ID3) → `TrackPlayer.reset()` → `add({ url, headers, title })` → `guardedSeek(resume)` → `play()`. Expired signed URL → re-resolve once (§2.4). `resume.ts`: save every 15 s and on pause/background.
4.6 Screens: library (paste box + list), player (transport, scrubber seeks on release, chapter list), settings (cellular toggle, budget per source with min 20, clear cookies, reset breakers with confirm, dev network log). `ErrorBanner.tsx` maps every `AppError.kind` to a plain message, including breaker countdown, budget reset time, and retry countdown with Cancel.
4.7 Test against one public-domain MP3 host the user picks (e.g. a file they host themselves). Watch the dev network log.

**Done when:** paste → play → resume works on device; network log for one fresh item shows ≤ 2 requests (probe + tag) spaced ≥ 2 s; reopening the same item shows 0 metadata requests (chapters cached) and 1 probe; every row of the spec's errors table has a banner; `npm run check` passes.

### M5 — japaneseasmr.com: native catalog backed by the site's own browser

Goal: browse the site as **native screens** (menu, lists of items with thumbnails, search, item page) and play items in the native player. The site is behind Cloudflare, so the app's own native requests can't load its pages. A hidden `WebView` that **the user** got through Cloudflare loads each page instead, and the HTML is parsed in TypeScript.

How requests flow:
- **Pages** (menu, listings, search, item pages): `siteNet = createNetClient({ fetch: webviewFetch, … })`. `webviewFetch(url)` runs `fetch(url, { credentials: 'include' })` *inside* the WebView page and posts back `{ status, headers, text }`. Same limits as everything else: policy `minIntervalMs: 3000`, `dailyBudget: 200`, the breaker on 429/5xx, and the network log.
- **Cloudflare challenge** (a 403/503 response with a `cf-mitigated: challenge` header or challenge HTML): `ChallengeError`. Never retried in code. The UI shows the WebView full screen on that URL with "Complete the check to continue". When the page loads normally, the WebView is hidden and the user's action is retried **once**.
- **Thumbnails**: `expo-image` straight from the image host (see 5.0c), with the censor setting applied (mosaic, D41).
- **Audio**: native player, after a probe through the main `net` client (see 5.0b).
- **Never** copy cookies out of the WebView, never solve or automate the challenge, never prefetch pages or images that aren't on screen.

5.0 **Blocking checks. The user does these in their own browser and reports back; Claude does not visit the site.**
   a. The site's terms and `robots.txt`: anything about personal use, apps, or limits?
   b. Audio: DevTools → Network → "media" → press play → copy the URL → open it in a **private window**. Does it play without a Cloudflare check?
      **Result (2026-12-09):** media is HLS (`https://v.weeab0o.xyz/<RJ code>.m3u8`), a different host from the site. It plays on the site in a private window; opened directly it fails because the host requires the site's `Referer`. No Cloudflare check reported on the media host. The adapter's `Referer: https://japaneseasmr.com/` is passed to the probe and to RNTP (§2.6). Still to verify on device: AVPlayer sends that header on every segment request.
   c. Thumbnail: right-click a thumbnail → open the image in a new tab → copy that URL → open it in a private window. Does it load without a check?
      **Result (2026-12-09):** no Cloudflare check, but the image host also requires the site's `Referer`. `Thumb.tsx` passes it through `expo-image` source headers.
   d. Save as "HTML only" into `src/adapters/japaneseasmr/__tests__/fixtures/`: `home.html`, `category-p1.html`, `search.html`, and `item-1.html`. The parser should extract the audio URL from `item-1.html`; add it to `urls.txt` only if the HTML-only save omits it. This reduced set does not validate page-2 pagination or alternate item layouts.
   - If (b) fails, stop: the audio can't play natively without bypassing the check. Ask the user (option: play inside the WebView, losing lock-screen chapters).
   - If (c) fails, thumbnails go through `webviewFetch` as data URLs, only for rows on screen (slower; ask first).
5.1 Install `react-native-webview`, `expo-image`, `@react-native-community/slider` (via `npx expo install`), then rebuild the dev client.
5.2 Pure parsers in `src/adapters/japaneseasmr/parse.ts`, each tested against the fixtures:
   - `parseMenu(html) → { label, url }[]`: the site's navigation menu / categories.
   - `parseListing(html, pageUrl) → { items: { title, url, thumb? }[], nextPage?: string }`: used for categories, the home page and search.
   - `parseItem(html, pageUrl) → { title, mediaUrl, thumb?, chapters? }`.
   - Layout mismatch → `ParseError` ("This site changed; adapter needs an update"), no retry.
5.3 `SiteAdapter` gets an optional `catalog` with those parsers, `homeUrl`, `searchUrl(q)`, `allowedHosts` (the site's hosts + `challenges.cloudflare.com`), and `headers()` = `{ Referer: 'https://japaneseasmr.com/' }`.
5.4 `src/site/SiteWebView.tsx`: one WebView mounted once in the root layout, hidden (zero size) unless a challenge is showing. It provides `webviewFetch` (a request id → promise map over `postMessage`, 15 s timeout, one request at a time, which the limiter already guarantees). `onShouldStartLoadWithRequest` allows top-frame `https:` only to `allowedHosts`; pop-ups cancelled (`javaScriptCanOpenWindowsAutomatically={false}` + a no-op `onOpenWindow`, D54); `mediaPlaybackRequiresUserAction`.
5.5 Screens (tabs: **Browse**, **Library**, **Settings**):
   - **Browse**: the site's menu as a horizontal row of chips at the top (plus a search field), and below it a 2-column grid of items (FlashList). Loads the next page only when the user reaches the end **and** the previous load has finished. Pull-to-refresh bypasses the cache. Listing pages are cached 30 min, item pages 6 h.
   - **Item** (`app/item.tsx?url=`): thumbnail, title, chapters (from the page or ID3), Play, and Add to Library.
   - States: loading skeleton, `ChallengeError` → the check screen, breaker/budget → the existing banner with countdown.
5.6 **Thumbnail censor** (Settings → slider from 0 to 100 %, default 100 %, persisted):
   - `src/components/Thumb.tsx`: one component used everywhere a thumbnail shows.
   - 0 % = clear; 1–99 % = a mosaic of square blocks (16 across at 1 %, ~7 at 50 %, 3 at 99 %; D41); 100 % = no image at all, a grey tile with the title's first letter (the image isn't even downloaded).
   - Long-press a thumbnail to peek at it clear for as long as you hold.
   - Lock-screen / Now Playing artwork is sent only when the setting is 0 %.
5.7 Live test on device: open Browse, scroll one category for 2 pages, open 1 item and play it. Read the network log, then stop and review with the user before going further.

**Done when:** the menu, listings, search and item pages render natively from the fixtures in tests and live on the device; the network log shows one page per user action, ≥ 3 s apart, with no requests while idle; a challenge shows the check screen and nothing retries behind it; the censor slider works at 0 / 50 / 100 % and 100 % downloads no images; `npm run check` passes.

### M6 — Hardening (real device)

6.1 Wi-Fi ↔ cellular handoff mid-listen → one re-probe, resume at saved position (check log: exactly one).
6.2 Airplane mode → pause, Retry button, zero requests while offline; reconnect → 1–3 s delay before anything.
6.3 Captive portal (or simulate with a URL returning HTML) → "Sign in to this Wi-Fi network first".
6.4 Background 10+ minutes locked; interruptions (call, Siri, alarm).
6.5 Mash play / retry 20× on a host with an open breaker → log shows zero requests.
6.6 Kill and relaunch during an open breaker → still open with correct countdown.
6.7 Document the re-sign routine in `README.md` (7-day free path or EAS path).

**Done when:** every item above verified on device and noted in `README.md`.

---

## 4. Decisions log

Decisions made to fill gaps or resolve conflicts in `onsei.md`. Change only with the user's agreement.

| # | Decision | Reason |
| --- | --- | --- |
| D1 | Probe and ID3 header merged into one `Range: bytes=0-9` request | Spec allows page + optional JSON + probe + header + tag = 5, but caps at 4. Merging fixes it and saves a request. |
| D2 | Min interval measured from end of previous request, not start | Stricter; slow responses can't produce back-to-back requests. |
| D3 | Breaker, backoff counters, budget and page cache persisted | Otherwise force-quitting the app resets every protection. |
| D4 | Budget counts every sent request incl. retries, probes, 304s | It measures load on the server, not "successful" work. |
| D5 | Per-item cap: 4 first attempts, 7 total attempts | Keeps the spec's 4 while allowing the retries its own table requires. |
| D6 | 4th consecutive 429 opens breaker; `Retry-After` > 5 min opens breaker instead of waiting | Spec's 30/60/120 ladder; long waits shouldn't hold a load open. |
| D7 | 200 to a Range request → abort body immediately | Without this a server ignoring Range would make the app download a whole multi-hour MP3. |
| D8 | ID3 tag > 4 MB → skip chapters | Prevents a huge read caused by embedded artwork or a bogus size. |
| D9 | `guardedSeek` covers every seek source, not only the scrubber | Each AVPlayer seek is a Range request; lock-screen and chapter taps are seeks too. |
| D10 | `pageCacheTtlMs` merges with `max` ("stricter" = fewer requests); short-lived signed URLs use `expiresAt` | Keeps "adapters can only tighten" meaningful for caching. |
| D11 | M1 uses a bundled, locally generated MP3 | Spec says no request reaches a real site before M2's limits exist. |
| D12 | Chapter fixtures generated locally with ffmpeg | Reproducible, no downloads, still real ID3 bytes. |
| D13 | Default UA `Onsei/<ver> (iOS; personal audio player)`; same UA passed to RNTP | Honest, stable, and consistent between metadata and stream. |
| D14 | Unknown-site fallback policy at M5: 5 s interval, 100/day | If the site publishes nothing, be more conservative than the generic default. |
| D15 | Request timeout 15 s; offline → no request is attempted | Avoids hung requests and retry storms on bad connections. |
| D16 | Repo root = app root (no `audio-player/` subfolder) | The folder already exists for this project; one less level. |
| D17 | Dev-only network log in Settings | The only practical way to verify the limits on a real device. |
| D18 | WebView/cookies libraries installed only at M5, only if the site needs sign-in | Avoids an unneeded native dependency and rebuild. |
| D19 | Own ID3 parser instead of `music-metadata` | `music-metadata` is Node/stream-oriented ESM; ~200 lines of TS is simpler and fully testable. CTOC skipped: sorting CHAP by start gives the order. |
| D20 | Kept simple: one stack (Library → Player, Settings), no tabs, no Sources screen until a site adapter exists | User asked for a very simple app. |
| D21 | Theme: black and grey only (`src/theme.ts`) | User request. |
| D22 | ID3 fixtures generated with Python `mutagen` (`scripts/make_fixtures.py`), not ffmpeg | ffmpeg isn't installed; mutagen is an independent ID3 writer, so the parser isn't tested against itself. |
| D23 | ESLint installed with `--legacy-peer-deps` | Unrelated `react-dom` peer conflict in Expo SDK 58; dev-only. |
| D25 | Site: `japaneseasmr.com`. Pages are opened by the user in a WKWebView; the app never fetches them from `src/net/` | The site is behind a Cloudflare bot check. A real browser with a person in it is the only non-evasive way through. |
| D26 | No cookie copying from the WebView (no `@react-native-cookies/cookies`) | Reusing `cf_clearance` from native code would be bypassing the bot check. |
| D27 | ~~Read-only capture script~~ replaced: pages are fetched by the WebView itself (`webviewFetch`) behind the normal limiter, one page per user action; parsing is pure TS over the HTML | User wants native browsing, not a website in a frame. The request still comes from the real browser that a person got through Cloudflare, at the person's pace; no cookies leave it and nothing touches the check. |
| D28 | Pop-ups and off-site redirects refused in the WebView; no ad blocking (frames: superseded by D54) | Ads are only visible for the few seconds the browser is open. Ad blocking breaks sites and may break their terms. |
| D30 | Page policy for the site: 3 s interval, 200/day; listings cached 30 min, items 6 h | Browsing needs page loads at human pace; 3 s is still stricter than the default 2 s. |
| D31 | Thumbnail censor 0–100 %, default 100 %; 100 % doesn't download images; long-press to peek; artwork on the lock screen only at 0 % | User request (like the ThreadMaster app). Defaulting to hidden is the safe choice for a phone used in public. |
| D32 | App becomes 3 tabs: Browse, Library, Settings | Browsing is now the main entry point; Library keeps saved items and resume positions. |
| D29 | If the audio file itself is behind the Cloudflare check, don't work around it: fall back to the site's own player in the WebView (user decides) | Same rule as D26. |
| D24 | M1 test MP3 not bundled; first audio is a direct link pasted in the app (through the net layer) | The net layer already exists, so the "no request before limits" goal is met without a bundled file. |
| D33 | HLS (`.m3u8`) is a second media kind. Probe = one GET of the playlist (no Range, HTML or non-`#EXTM3U` → `NotAudioError`, variants/segments never fetched); no ID3 step, chapters only from the adapter; queued with `TrackType.HLS`. The MP3 path stays for direct links. | The chosen site serves HLS, not single MP3s. Segment requests come from AVPlayer (like MP3 Range reads) and are bounded by `guardedSeek`. |
| D34 | Page cache: listings and items both use the 6 h default (adapters can't set a TTL below the default, D10; supersedes the 30 min in D30); pull-to-refresh bypasses it. Cached pages are stripped of `<script>`, `<style>`, `<svg>` and comments (~3× smaller; parsers proven identical on the fixtures) and the cache is capped at 4 M characters total (LRU). | 30 min for listings would loosen a default. Unstripped pages (300–400 KB) × 200 entries would be ~80 MB rewritten to AsyncStorage on every page. |
| D35 | Pages are requested by the WebView with its own (WKWebView/Safari) User-Agent; the media and thumbnail hosts get the app's `Onsei/…` UA from native code. No custom UA is injected into the WebView. | Both are honest and fixed. Changing the browser's UA to the app's would be the kind of fingerprint fiddling rule 7 forbids. |
| D36 | A challenge always needs a tap ("Complete check" in the banner). ~~If the WebView already shows the check, opening it costs no request; otherwise~~ (superseded by D58: every open is) it is one navigation through `siteNet.external()` (breaker, budget, limiter, log). After the person gets through, the action is retried once, and that retry reuses the page the WebView ended on (no extra request). | No automatic retry or navigation behind a challenge, ever; and no wasted request after a solve. |
| D37 | The "Stream on cellular" switch applies to audio only; site pages load on cellular. | Pages are small and each is a user action; the switch's name says streaming. |
| D38 | `src/site/bridge.ts` contains a `fetch(` call **inside a JavaScript string** injected into the WebView page. It is the one allowed exception to "only `client.ts` calls fetch": it runs in the browser, and it is only ever invoked as the `fetch` of `siteNet`, behind the full §2.2 pipeline. | The M2 grep check will show this line; it is not a native request. |
| D39 | Two NetClients (`net` for native requests, `siteNet` for WebView pages) persist under separate keys (`onsei:net:*` and `onsei:site:net:*`, via `prefixedKV`). Settings shows both logs merged and resets both breakers. | Sharing keys would let one client's write-through overwrite the other's breaker/budget state. |
| D40 | The site WebView never gets `about:blank` (or any host-less URL) as `source.uri`; its blank state is an `html` source. | react-native-webview sends host-less URLs to `loadFileURL`, which throws on iOS and killed the app on relaunch (seen in the simulator log, 2026-12-09). |
| D41 | Censor 1–99 % is a mosaic, not a blur: expo-image decodes the thumbnail small and computes a blurhash natively, and `censor.ts` samples it at block centres (16 → 3 blocks across). No new library (Skia was offered; user chose this). 100 % still downloads nothing. | User wants it unreadable at ~50 %, not soft. A blurhash has at most 9×9 components, so even 1 % stays a coarse mosaic. |
| D42 | Comments: the item page's own comment page is shown with no extra request; older comment pages (`/<id>/comment-page-N/`) load one per tap on "Older comments", through `siteNet`, cached like any page. | Same "one page per user action" rule as listings. |
| D43 | Offline, a site page that was opened before is shown from the page cache (`staleIfOffline`, even if expired) with an "Offline · saved copy" note. Zero requests; nothing refreshes it automatically when the network returns. Audio is not cached for offline (rule 6: no bulk download). | Reading what you already opened costs the site nothing. |
| D44 | AVPlayer is asked to buffer up to 25 min ahead (`minBuffer: 1500` → `preferredForwardBufferDuration`). Memory only (~25–40 MB), lost when the app closes; iOS may buffer less. Player and mini player show a buffered strip. | User's choice (offered: full track / ~30 min / unchanged), after the trade-off was explained: full-track buffering would be a bulk download (rule 6). A 25 min window survives most drops with a much smaller burst than the full track. These segment requests are made by AVPlayer, outside the app's limiter. |
| D45 | Site pages are compacted before caching (`compactPage`: only menu, listing cards' title+image, next link, title, media, chapters, comments; ~13 K / ~35 K chars instead of ~130 K / ~100 K). Parsing a compacted page is tested identical to parsing the full page on every fixture. Cache cap raised to 400 entries / 8 M chars (~250–400 pages offline). | User wants to re-read many pages offline. Bigger caps only mean fewer requests. If a page isn't recognised, it falls back to `stripPage`. |
| D46 | Item screen shows the work's description (`#jp-desc`, else `#englishDesc`: text, headings, images). Collapsed by default (5 lines, no images); "Show full description" loads its images, through the censor. Description is never shown on the player. Library opens site items on their item screen; direct links still open the player. | User request. Collapsing keeps "only what's on screen / what the person asked for" true for images. |
| D47 | Sleep timer in the app (`src/player/sleep.ts`; RNTP's isn't available on iOS): N minutes (30 s fade) or end of the current chapter (8 s fade; follows seeks; a new track cancels it), then pause and restore volume. Library rows show progress from the saved position and the track length the player reports (`Item.duration`). A finished track restarts from 0. Root `ErrorBoundary` so a render error can't close the app. | User request (sleep timer, progress bars); review fixes. No network requests involved. |
| D48 | Item cover is read from the page as the server sends it (player `poster`, then `#img_cover_thumbnail`, og:image, the gallery), with the listing card's image as a fallback; the fixture is a browser-rendered page whose `data-poster` came from the player script, which hid this. Gallery (`div.fotorama` images, else cover + description images) as a strip under the cover and a full-screen viewer that renders only the visible image and its neighbours. RJ code (badge on the cover), circle and CV from `#work_title_jp` / `#voice_actors`. A failed image is not remembered as failed: one automatic retry after a random 3–6 s, then tap to retry. App icon: 音 on grey (`scripts/make_icon.py`). | User request; cover bug (letter tile at censor 0). Image hosts are outside the page limiter (§2.9) like a browser's images; retries are capped at one automatic per image per view. |
| D49 | Nothing is ever injected into a site page except `PAGE_SCRIPT` (read after load end) and the in-page fetch. While the check screen is open, a **native** black "Loading…" cover sits over the WebView from each navigation start until the page is the check again (or the check completes); ~~it lifts after 20 s or on a load error~~ (superseded by D54: it never lifts except on the check). | User: don't show the site after the check. Two attempts that changed the page itself (reading at DOMContentLoaded + `window.stop()`, then a CSS curtain inside the page) both gave "no list of works on the page" on the live site; the only shared change was code running inside the site's page. Rule: never run code in a site page beyond reading it. |
| D50 | Circle (category link in the tagline), each CV (the tag with the same name) and every tag (`p.post-tags`) are tappable and open `app/list.tsx`, the same grid as Browse (`src/components/Listing.tsx`). Item screen shows 10 tags, then "+N more". Only site URLs are accepted. | User request. Each tap is one page request, like a Browse category. |
| D51 | Browse's menu shows only pages that list works (home with its sort query, `/category/…`, `/tag/…`); the site's index pages (`/tags/`, `/cv/`, `/circles/`), `/info/`, `/request/` and `/extended-search/` are left out. Any page over 5 M characters is refused inside the WebView and answered as HTTP 413 (no retry, no breaker, nothing parsed or cached). | Opening CV froze the app: an index page of every CV is several MB, parsed on the JS thread. Index screens can come later from hand-saved fixtures. |
| D52 | Tag stacking in the Browse search bar: tags learned from opened item pages (`src/store/tags.ts`, up to 3000, no request made to collect them) are suggested while typing; picked tags open the site's documented `/tag/a+b/` (all must match), or `?s=<text>&tag=a+b` when text is typed too (WordPress's own AND rule; not yet verified on the site). `-word` exclusions are passed to the site's search unchanged. Long-press a tag on an item to add it. Library label shows "Track N/M" from the saved position. | User request. |
| D53 | A saved page that fails to parse is dropped from the page cache (`siteNet.forget`), so a bad copy can't keep failing for 6 h. `PAGE_CACHE_VERSION` in `store/catalog.ts`: a build with a new number drops all saved pages once at startup (bump it whenever a build may have saved unreadable pages). Settings → "Clear saved pages". No requests involved. | The fixed build still showed "site changed": pages saved by the broken build (cached 6 h, kept across app updates) were served from the cache. |
| D54 | No ads, ever. (1) `originWhitelist={['*']}` so every request reaches our guard: with a narrower list react-native-webview sends non-matching URLs (itms-apps://, http://, app schemes) to `Linking.openURL` itself. (2) Frames and the top frame load only from the site and `challenges.cloudflare.com`. (3) `onOpenWindow` set to a no-op so iOS cancels every pop-up (without it the library loads the pop-up in the same WebView). (4) `allowsLinkPreview={false}` (native default is on). (5) While the check screen is open, a native cover hides the WebView by default and lifts only on a fresh report that the current document is the check (`createCoverState`: titles left over from the previous document are ignored while a navigation is pending). No timeout or load error reveals the site; the cover catches touches; after 20 s a note says to Cancel. Nothing is injected into the page (D49 holds). | User saw a full-page site ad / pop-up after tapping an item: the old 8 s fallback lifted the cover over a site page, and the stale-title event after load start could too. Library behaviour verified in `node_modules/react-native-webview` 14.0.1 source. |
| D55 | App text in English and Japanese (`src/i18n.ts`: one table of [English, Japanese] pairs, `t()` / `useT()`, no library). **Japanese is the default**; Settings → 言語 switches (each language named in itself). Japanese style: です/ます with plain everyday words, messages rewritten rather than translated word for word. Only the app's own words: titles, tags, comments and descriptions come from the site as they are (the site already gives Japanese titles). English parse-error details stay as a second line so reports can name the missing part. Settings → タグを表示 hides tags on the item screen (circle and CV always show; tags are still learned, so suggestions in Browse search stay). | User request, 2026-12-10. |
| D56 | A list's next pages (scroll to the end) use a saved copy only if it was saved at or after the list's first page (`savedAfter` in `NetClient.get`); an older copy is loaded again. Still one request per scroll to the end; offline copies (D43) unchanged. | Page 1 loaded fresh while `/page/2/` came from a copy hours old: new posts had moved everything down, so page 2 showed older works and skipped the ones that moved onto it. Clearing saved pages was the only way out. |
| D57 | The item's audio link is the first `.m3u8` in a `<source>`/`<video>`/`<audio>` `src` (else a real audio file: mp3, m4a, …); **`.mp4` is never accepted**. Position, classes and `data-poster` are not used. At startup, `.mp4` links stored on site items by older builds are forgotten (no request), so they are read again from the item page. | The parser took the first media element with a media link; on item-2.html a video ad (`bkcdn.net/….mp4`) sits above the player, so Play probed the ad → "Got a web page instead of audio". `data-poster` was avoided because the site's player script adds it (D48), so the live page may not have it. |
| D58 | Every "Complete check" tap loads the page fresh (one navigation through `siteNet.external()`), even if the WebView still shows an older check; the check screen has a **Reload** button (same single governed navigation, ignored while one is on its way). Cancel drops a load still waiting in the limiter. Never automatic, no timer. | User: after a check that didn't load, Cancel + reopen showed the same stuck check (D36 reused it to save a request). |
| D59 | Headphone / lock-screen play-pause: the player's real state decides (`src/player/remoteMath.ts`), not the command name. Pause while nothing is playing → play; finished track → back to 0 and play; nothing loaded or player failed → `playItem` once (one probe, through the breaker); nothing while the app is already loading. | RNTP 4.1.2 maps the headphones' toggle to Pause unless its native state is exactly `paused` (`RNTrackPlayer.swift`), so a paused track couldn't be resumed from headphones. The in-app and phone controls worked. |
| D60 | Lock-screen artist line: the voice actors (joined with 、), else the circle, else "Onsei". Stored on the item (`Item.artist`) when its page is opened, so playing from a playlist shows it too. | User request. |
| D61 | Library = playlists (`src/store/playlists.ts`, pure + tested). **あとで聴く / Listen later** always exists, first, can't be renamed or deleted; the old Library list moved into it once at startup (after the library has loaded, never on a half-loaded state). **再生履歴 / Recently played**: automatic, last 50 played, shown after Listen later once non-empty. A work can be in any number of playlists; "Save" on a work opens a YouTube-style sheet (square box, filled when in; no tick marks; no creating there). Playlists are created / renamed / deleted only in the Library tab (2-column grid, same size as Browse; cover = most recently added work with a thumbnail, through the censor; empty = first letter). Long-press a work in a list to remove it from that list; the work and its resume position stay. Direct links are pasted inside a playlist. No requests. | User request, 2026-12-11 (choices: several playlists, Listen later, Recently played). |
| D62 | Hardening review (2026-12-11). (1) Rule 2 for the stream: every resume (player screen, mini player, headphones / lock screen, end of an interruption) goes through `resumePlayback()` and every seek through `guardedSeek`, both refusing while the media host's breaker is open (`src/player/streamGuard.ts`); ESLint allows `TrackPlayer.play` only in `loadItem.ts` and `streamGuard.ts`. (2) A response announcing more than 8 MB (`MAX_RESPONSE_BYTES`) is refused before its body is read (413, no retry, no breaker). (3) Catalog screens refuse any non-site URL (e.g. from an `onsei://` link) before anything is queued. (4) Damaged playlist data in storage is repaired on load. | Before, only loading a track checked the breaker; resuming or seeking let AVPlayer fetch from a paused host. A probe of a wrong link could read a whole large file into memory. |
| D63 | Favourites (`src/store/favourites.ts`, pure part `favouritesMath.ts`): ☆ next to each CV, the circle and each tag on the item screen; managed in **Settings → お気に入り** (声優 / サークル / タグ, tap a name → its list, ★ removes). Also chips in Browse after the site's sections: a CV or tag chip goes into the search bar (filled while in), tapping again takes it out, and nothing loads until 検索; a circle chip opens its list directly (circles are categories on this site and can't be combined with tags). Stored on the phone, repaired on load, max 300. | User request, 2026-12-12. Adding tags doesn't cost a request each; only the search does. |
| D64 | Taste (`src/store/taste.ts`, pure `tasteMath.ts`), fed only by item pages the person opens and the player's position saves (no request, ever). Points per work: opened 1, 5+ min +2, half +3, finished (last 10 %) +5, in a playlist +3, finished again +4; stopped within 2 min and not back for 3 days −2; points halve every 60 days. A bare open doesn't teach a taste. Traits scored per kind: tags × rarity among all opened works (binaural ≈ 0), CVs and circles not damped; a trait needs 2 works; a favourite adds 3× the strongest learned trait. **あなたの好み / Based on your taste** (Library, after 再生履歴, shown from 3 works, max 30, read-only): opened-but-unfinished works ranked by fit, plus never-opened works that the site's "More Like This" boxes (parsed from item pages already loaded) of 2+ liked works point to; no labels. Finished works are dimmed in Browse and lists (Settings switch, on). Settings → 好みをリセット clears it (favourites stay). Max 600 works / 1500 related works stored; damaged data repaired on load. Works saved or played before this build are learned once, in the background after startup, from the copy of their page already saved on the phone (`siteNet.savedPage`: read-only, never sends), dated by when that page was saved; works without a saved copy wait until their page is opened. | User request (options discussed: titles rarely name the CV, so unopened works can only be found through the site's own related boxes). |
| D65 | Sort rows under Browse's chips and on every list (`src/adapters/japaneseasmr/sort.ts`). Options are read from the page itself (`div.sort-type`, or the home menu's "Sort posts by"); the site's sort entries left the chip row. **The app builds every sorted and paged address itself** from the current list, never following the site's sort links: on a words + tags search those links drop the tags (wordandtag.html). The person checked words + tags + sort (and 2 tags) in their browser. Periods filter (e.g. year = works from the last year). Random: always loaded fresh, no "load more". "Load more" is built from the requested address and only goes to a later page. Max 5 tags per search. Placeholder 作品を検索. Sort bar and related box kept in compacted pages; older saved copies show the rows after a refresh. | User request; the tag-dropping links were found in the person's saved pages. |
| D66 | Tapping 探す while on Browse goes home (新着, search cleared, scrolled up; already home → only scrolls; the home page usually comes from a saved copy). From another tab it just switches back, keeping the list as it was. | User request. |
| D67 | The mini player also shows at the bottom of the pushed screens (item, list, favourites, playlist), mounted once in the root layout with room left under each page; never on the player screen; the Cloudflare check screen still covers it. | User request, 2026-12-13. |
| D68 | Long-press a cut-off title (Browse/list cards, Based on your taste rows, mini player, player screen, track names on the item screen and in the player's track list) → a popup with the whole name, selectable to copy (`src/components/FullTitle.tsx`). Playlist rows keep their long-press (remove), whose dialog already shows the whole name; thumbnails keep long-press = peek. | User request: long names were cut everywhere. |
| D69 | A work counts as finished once listened past 75 % (`FINISH_FRACTION` in `sleepMath.ts`, shared by the Library label, taste points and dimming; supersedes D64's last 10 %). Library shows "Finished · N left" with the bar where you are. Reopening still restarts from 0 only within the last 30 s, so a work finished at 80 % resumes where it was. | User request, 2026-12-13. |
| D70 | Listening stats (`src/store/stats.ts`, pure `statsMath.ts`): only time actually playing counts (the player's position moving forward by ≤ 5 s between 1 s reports; pauses, loading and seeks add nothing), written every ~15 s with the position save. Per local day (800 days kept), per work (600), per CV / circle / tag (2000; names learned when an item page is opened, or from saved pages at startup, zero requests); finished works counted per day when taste counts a finish (past 75 %). Library shows a strip at the top (this week · today); tap → `app/stats.tsx`: today / week (from Monday) / month / all-time tiles, a 7- or 30-day bar chart (one series, tap a bar for its day), finished this month / in all, top 10 works, top 5 CVs and circles, top 8 tags (each ≥ 1 min). Settings → 再生の記録をリセット. Repaired on load. No requests, ever. | User request, 2026-12-13 (choices: top of Library; time, top CVs/circles, works, tags). |
| D71 | Mini player swipe: left = next track, right = previous (more than 3 s into a track → its start, like the lock screen's previous); only for works with several tracks, not while loading or failed; both go through `nextChapter` / `previousChapter` → `guardedSeek` (≤ 1 seek/s, refused while the media host's breaker is open). Built with React Native's own `PanResponder` (no gesture library): it takes over only once the finger clearly moves sideways, so tap and long-press work as before. The mini player shows "Track N/M" when there are several. | User request, 2026-12-13. |
| D72 | Light haptics (`src/haptics.ts`, `expo-haptics`, a new native module): long-presses that do something (full title, thumbnail peek, remove from playlist, playlist menu, add tag to search), save/unsave in the playlist sheet, favourite ☆, mini player swipe-skip, play/pause in the mini player and player. Never throws. | User request (key actions only, not every button). React Native's `Vibration` is a long buzz on iOS. |
| D73 | Hardening review of D67–D72 (2026-12-13). (1) `SiteWebView` is `React.memo` (no props): the root layout now re-renders on navigation and playback start/stop, and none of that may reach the WebView. (2) Stats keep works with listening time ahead of works only opened when over the 600 cap. (3) Stats are written once a minute while playing (pause, track change and errors write at once), not every 15 s. (4) `package-lock.json` keeps the previous resolution plus only `expo-haptics` (the install had dropped transitive packages such as reanimated / gesture-handler); verified with a clean `npm ci --legacy-peer-deps`. (5) Checked: `SafeAreaProvider` wraps the root layout (expo-router `ExpoRoot`); no new request paths (swipe → `guardedSeek`, play → `resumePlayback`); grep of `fetch(` / TrackPlayer calls unchanged. The IPA workflow takes a `label` input for the file name. | User asked for a thorough check before building two IPAs. |
| D74 | Old works in listening stats: once, after startup (end of `learnFromSavedPages`), works played before stats existed are added with time **estimated** from how far each got (max of taste's furthest point and the saved resume position, capped at the length), minus what stats already measured for them. Names come from the stats entry (saved pages) or taste's slugs; finishes from taste minus those stats already counted. Estimates go to works, top lists, "All time" and "finished in all" (`earlier`), never to a day/week/month or the chart; the stats screen says how much of All time is estimated. Reset stats doesn't redo it. Zero requests. | User request, 2026-12-13. Real listening time before D70 was never recorded, so an estimate is the only honest option. |
| D75 | The pushed screens' mini player (D67) is part of each screen (the stack's `screenLayout` wraps item / list / favourites / playlist / stats in `WithMiniPlayer`), not an overlay over the whole app, so it slides in and out with its screen. The root layout no longer reads the route or the player. Verified in expo-router's `useDescriptors` / `NativeStackView`: the layout is rendered inside the native screen's content. | User saw two mini players for a moment when going between a list/item and Browse/Library: the overlay only hid after the route changed, at the end of the slide. |
| D76 | UI redesign from the person's two reference images; colours unchanged (D21). **Home** is a new first tab (Home / Browse / Library / Settings) and loads no site page: Continue listening (last unfinished work), **Picked for you**, Recently played, Listen later. Because Browse now mounts only when opened, starting the app sends no site request. Picked for you (`src/store/home.ts`, pure `homeMath.ts`, tested): 10 works drawn at random, weighted, from data already on the phone: taste fits, works that one or more liked works' "More Like This" boxes point to, saved and unfinished works, works finished over 2 weeks ago, and pages opened but not played; places are reserved per group. The last 60 shown are remembered and used again only when nothing else is left, so mixes differ while the pool is big enough. New mix: app start, back after 30 min away, pull to refresh, tap on the Home tab; topped up while old works are learned at startup. Recently played and Based on your taste moved from Library to Home. Icons: SF Symbols through `expo-symbols` (new native module; the next IPA must include it), all in `src/components/Icon.tsx`. Mini player: floating rounded bar with a next-track button. Player: large cover, track breaks on the scrubber, track list in a sheet. Item page: cover beside the title, numbered tracks with lengths (first 8, then "Show all"), tags and description below. `package-lock.json` again keeps the old resolution plus only the two new packages (D73). | User request, 2026-12-18. No waveform (the app never has the whole audio, it would be made up) and no square covers (4:3 art would be cropped). |
| D77 | One look on every screen. **Grey glow:** background `#0d0d0d` instead of pure black, with a light grey fade at the top of every screen (`components/Glow.tsx`, a bundled dithered image from `scripts/make_glow.py`; headers use its top colour `c.glow`, so there is no seam; `TOP`/`BASE` there must match `theme.ts`). Cards are see-through whites; sheets, pop-ups and the mini player use solid `c.sheet` / `c.bar`. **Player:** slides up, closes with the down arrow or a drag down that starts in the cover's area (`gestureResponseDistance`, so the scrubber keeps its touches); it is a card, not a native modal, because the app's pop-ups open from the root. Save and "…" sit beside the title; "…" (`PlayerMenu.tsx`, replaces `SleepButton.tsx`) holds the sleep timer and the work's page; tracks are top right. **Home:** row of favourite voice actors (tap = one list page, like on a work's page). No outlined boxes, text symbols as icons or small-capital headings left; text sizes and sheets come from `theme.ts`. | User request, 2026-12-18: full black felt off; chose a plain light grey glow over one coloured by the cover. |
| D78 | Hardening review of D76–D77 (2026-12-18). (1) `FullTitleHost` is also mounted inside the player's track sheet: iOS can't show a root pop-up over an open sheet; only the newest host shows. (2) The player always has its down arrow, also for a work no longer in the library, and Home is the fallback when there is nothing to go back to; its header is memoised (it was rebuilt every second). (3) "Open the work's page" goes back to the page if the player was opened from it. (4) Opening the player uses `router.navigate`, so a double tap opens it once. (5) Storage: a failed read is tried once more, then that store is not written in that run (before, an empty library could overwrite the saved one); unparsable text is kept under `<key>:damaged`; library items and positions are repaired on load (`libraryMath.ts`, tested). (6) Checked by mounting every screen through the real router (both languages, with and without data, censor 0/50/100, real fixture pages, Browse → item → play) with a temporary test: needs `@testing-library/react-native`, which is not a project dependency. | User asked for a thorough check before the next IPA. |
| D79 | Pure black again (the grey glow of D77 and its image are gone). Depth comes from a hair-thin see-through white outline (`c.line`, `outline` in `theme.ts`) on covers, cards, sheets and bars, and from glass bars (`components/Glass.tsx`: Apple's Liquid Glass through `expo-glass-effect` on iOS 26, a dark solid with the outline before that; never animate its opacity). The tab bar floats (`TabBar.tsx`) and lists scroll under it: every scrolling screen ends with `useBottomSpace()` (`dock.ts`). Movement: cards and buttons give under the finger, the cover is smaller while paused, the playing track's waves move, track names fade over. Home's Continue listening is one large card with the whole cover. | User: the grey ruined it; reference is Apple Music (`inspo/`). |
| D80 | **One player panel** (`PlayerPanel.tsx`, mounted once in the root layout; `onePlayer.test.ts` guards it): the mini and the full player are the same view at two sizes and follow the finger. The `/player/[id]` screen is gone; `openPlayer(id)` in `panelStore.ts` loads or resumes and opens it, so Play on a work opens the player. Mini: tap / swipe up opens, sideways skips (D71). Full: swipe down anywhere but the scrubber closes, swipe up or the tracks button brings the tracks; with tracks open, down scrolls the list first, then closes the tracks, then the player. Decisions are pure (`panelMath.ts`, tested). Work page: while its audio runs, the big button is Pause. Opening a work (`WorkLink.tsx`): its cover grows into the page and shrinks back (Apple's zoom, iOS 18+, else a slide), with cover and title passed along so the page isn't empty. Supersedes the wiring of D67, D75, D77 (player route) and D78 (1)-(4). `react-native-gesture-handler`, `react-native-reanimated`, `react-native-worklets` and `expo-glass-effect` were already in the app through expo-router; now direct dependencies at the same versions (added to both package files by hand, see D73). No new request paths. | User request, 2026-12-18. |
| D81 | Settings local backup exports a versioned JSON file through the system Files picker. It includes the library, playlists, resume positions, history, favourites, listening stats, and taste data. A confirmed restore replaces those stores at restart and can retry an interrupted write. The backup carries no audio, saved pages, browser cookies, or request-limit state. Uses the Expo file module already bundled with the SDK. | User requested local backup and restore. |
