# Onsei

Personal, sideloaded iOS player for long audio releases with chapters. It has native Browse, Library and Settings tabs for one site (japaneseasmr.com). Its rate-limited network layer makes it behave like one person listening.

- `onsei.md`: product spec
- `CLAUDE.md`: build contract, rules and decisions log (read its section 0 before changing anything network-related)

## Develop (Windows is fine)

```
npm install
npm run check          # typecheck + lint + 90 tests, no network
npx expo start --dev-client
```

## Build to an iPhone

The app uses native modules: track player, WebView, expo-image and slider. Expo Go can't run it, so you need a **development build**. Rebuild after any native dependency changes (M5 added three).

1. Set your bundle ID in `app.json`: `ios.bundleIdentifier` is still the placeholder `com.yourname.onsei`.
2. Pick one path:
   - **Paid Apple Developer account (works from Windows):**
     ```
     npm i -g eas-cli && eas login
     eas device:create                      # register the iPhone (open the link on the phone)
     eas build -p ios --profile development
     ```
     Install from the link EAS gives you, then run `npx expo start --dev-client` and open the app.
     Re-signing: development builds last as long as the provisioning profile (about a year). Rebuild when it expires or after native changes.
   - **Free Apple ID (needs a Mac once per build):**
     ```
     npx expo prebuild -p ios
     open ios/Onsei.xcworkspace             # set your team, run on the device
     ```
     Free-account apps expire after **7 days**. Re-sign weekly, either from Xcode on the Mac or from Windows by re-signing the `.ipa` with Sideloadly.

### Unsigned IPA from GitHub Actions (sign it yourself with iloader)

`.github/workflows/ios-unsigned.yml` builds `Onsei-<Release|Debug>-unsigned.ipa` on a macOS runner. It runs `npm run check`, then `expo prebuild`, then `xcodebuild` with signing turned off, then zips `Payload/Onsei.app`.

1. Push this repo to GitHub. The workflow file must be on the default branch.
2. Actions → **iOS unsigned IPA** → **Run workflow** → pick a configuration:
   - **Release:** a standalone app, the one to use day to day. The dev network log is hidden.
   - **Debug:** a dev client. Run `npx expo start --dev-client` on your PC on the same Wi-Fi and open it from the app. It shows the network log you need for the device checklist below.
3. Download the artifact (a zip containing the `.ipa`), then sign and install it with iloader.

It's manual-only because macOS minutes cost 10× on private repos. A run takes roughly 20–40 minutes.

## Device test checklist

Turn on the dev network log: Settings → Network log (dev builds only). Every check below is read from it.

### M1/M4: player
- [ ] Paste a direct `.mp3` or `.m3u8` link in Library → it plays.
- [ ] Locked for 5+ min, it keeps playing; lock-screen play/pause/±jump work.
- [ ] A phone call pauses it, with no auto-resume after a permanent interruption; unplugging headphones keeps it paused.
- [ ] Reopening an item resumes at the saved position.

### M5.7: site (stop and review the log afterwards)
- [ ] Open Browse. On first use expect "The site wants a quick browser check" → tap **Complete check**, do it yourself, and the list appears.
- [ ] Scroll one category for 2 pages: each page is **one** `japaneseasmr.com` line, **≥ 3 s apart**, and nothing appears while idle.
- [ ] Open an item → play. Expect one `v.weeab0o.xyz` GET (the playlist probe), then audio.
- [ ] **Audio stops after a few seconds?** The player probably isn't sending `Referer` on the stream's segments. Report it rather than working around it.
- [ ] Censor slider at 0 / 50 / 100 %: clear / pixelated mosaic / letter tiles. At 100 % no images load at all. Long-press peeks.
- [ ] Lock-screen artwork appears only at 0 %. It may still not appear, because the player fetches artwork without the `Referer`.

### Added after the first device run
- [ ] Close the app completely and reopen it several times: no crash at the loader (D40).
- [ ] A newer item shows its chapters (from the track list under the site's player) and its comments; **Older comments** loads one more page per tap.
- [ ] **Show full description** opens text and images; images follow the censor setting.
- [ ] Library: tapping a site item opens its item screen (not the player). Rows show a progress bar and "… left" / "Finished".
- [ ] Mini player above the tabs: title, thumbnail, Play/Pause, tap opens the player.
- [ ] Buffered strip (grey) runs ahead of the playhead; after ~1 min, airplane mode keeps playing until the strip runs out (D44).
- [ ] Offline, reopen pages you visited: "Offline. Showing the copy saved …" (D43).
- [ ] Sleep timer: 15 min shows a countdown in the player and mini player, fades over the last 30 s, then pauses. "End of this chapter" pauses at the next chapter start. Turn off restores normal volume.
- [ ] A finished track (Library says "Finished") starts again from the beginning when played.
- [ ] Open an item from Browse with censor at 0 %: the cover shows (not the letter tile). The RJ code sits on its top-left; Circle and CV show under the title.
- [ ] Gallery strip under the cover; tapping an image (or the cover) opens the viewer: swipe, pinch to zoom, swipe down or Done to close. Censor applies.
- [ ] Airplane mode on, open an item with uncached images: "Image didn't load · Tap to retry" appears after one automatic retry; tap after reconnecting loads it.
- [ ] Home screen shows the 音 icon.
- [ ] Item: tap the circle, a CV name and a tag: each opens its list (title shows what was tapped), scrolls to more pages, back returns to the item. "+N more" expands the tags.
- [ ] Search bar: after opening a few items, typing part of a tag suggests it; add two tags → Search lists works with both (`/tag/a+b/`). Add text too (e.g. `-2020`) → still filtered. Long-press a tag on an item adds it. Library rows show "Track N/M · … left".
- [ ] Cloudflare check: only the check is visible; when it passes, the screen goes straight back to the app (black for a moment at most, never the site or its ads).
- [x] Cloudflare check appears and can be completed (frames are limited to the site + `challenges.cloudflare.com`, D54). If it hangs on "Loading…" for 20 s, the frame rule is the suspect.
- [ ] No ad or site page ever shows: tap items, open and cancel the check; nothing opens Safari or the App Store on its own (D54).

### Added 2026-12-11 (D57–D61)
- [ ] The work that said "Got a webpage instead of an audio" (鳥籠のサンドリヨン2) plays now (D57).
- [ ] Cloudflare check: Cancel, then tap Complete check again → a fresh check loads (not the old stuck one). **Reload** on the check screen loads it again. Still never the site or an ad (D58).
- [ ] Headphones: play, pause with the headphone button, wait a bit, press again → it resumes. Also after it has paused for a few minutes, and with the app closed in the background (D59).
- [ ] Lock screen shows the voice actors (or the circle) under the title instead of "Onsei" (D60).
- [ ] Library tab: playlists as a grid; あとで聴く first, holding everything that was in the old Library with its progress. ＋ New playlist, rename/delete via ⋯. Covers follow the censor setting; an empty list shows its letter (D61).
- [ ] Item → Save → sheet with every playlist; tapping fills/empties the box immediately; several at once. The button then says 保存済み.
- [ ] Play something → it appears at the top of 再生履歴. Long-press a work in a list → remove it from that list only.

### Added 2026-12-12 (D63–D66), IPA run 48981072058
- [ ] Search bar says 作品を検索. A 6th tag is refused with "タグは1回の検索で5つまでです。".
- [ ] Item page: ☆ next to each CV, the circle and each tag; tap → ★. Settings → お気に入り lists them in 声優 / サークル / タグ; tap a name → its works; ★ removes it (D63).
- [ ] Browse: favourites appear after the site's sections. A CV/tag chip goes into the search bar and fills; tap again → gone from both. Nothing loads until 検索. A circle chip opens its list directly.
- [ ] Sort rows under the chips: home shows 新着 · 人気 · コメント数 · 古い順 · タイトル順; a tag / multi-tag / search list shows 新着 · 人気 · ランダム. Under 人気 the periods appear. Each tap loads once (D65).
- [ ] Words + tags search (e.g. ツイン + 純愛) → 人気 → still only 純愛 works. Scroll to the end → page 2 keeps words, tags and order. ランダム → no "load more"; pull down → new shuffle.
- [ ] Finish a work → it's dimmer in Browse and lists. Settings → 聴いた作品を暗くする off → normal again (D64).
- [ ] After finishing / saving a few works, ライブラリ shows あなたの好み (after 再生履歴). It has no ⋯ menu; tapping a work opens it. Settings → 好みをリセット empties it (favourites stay).
- [ ] Works already in your playlists / 再生履歴 count toward あなたの好み without opening them again (if their page was saved on the phone).
- [ ] On Browse, tap 探す again → back to 新着 at the top, search cleared. From another tab, 探す → Browse exactly as you left it (D66).
- [ ] Lists opened before this build show sort rows after a pull-to-refresh (their saved copies didn't keep the sort bar).

### M6: hardening
- [ ] Wi-Fi ↔ cellular switch mid-listen → exactly one re-probe, resumes at the saved position.
- [ ] Airplane mode → pauses with Retry, zero requests while offline; on reconnect, a 1–3 s delay before anything.
- [ ] Captive portal (or a URL that returns HTML) → "sign in to this Wi-Fi network first".
- [ ] 10+ min in the background, locked; interruptions from a call, Siri and an alarm.
- [ ] Mash play/retry 20× while a site is paused (breaker open) → zero requests in the log.
- [ ] Kill and relaunch during an open breaker → still paused, with the right countdown.
