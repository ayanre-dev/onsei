// App text in English and Japanese. Japanese is the default (Settings → 言語 / Language).
// Only the app's own words are here: titles, tags, comments and descriptions come from the site
// as they are. Each entry is [English, Japanese]; {name} is filled in by t().
// Japanese style: です/ます, plain everyday words, no stiff keigo.

import { useSyncExternalStore } from 'react';

export type Lang = 'ja' | 'en';

const S = {
  // Tabs and navigation
  'tab.home': ['Home', 'ホーム'],
  'tab.browse': ['Browse', '探す'],
  'tab.library': ['Library', 'ライブラリ'],
  'tab.settings': ['Settings', '設定'],
  back: ['Back', '戻る'],

  // Common
  cancel: ['Cancel', 'キャンセル'],
  close: ['Close', '閉じる'],
  retry: ['Retry', '再試行'],
  done: ['Done', '完了'],
  showLess: ['Show less', '閉じる'],
  loading: ['Loading…', '読み込み中…'],

  // Errors (ErrorBanner)
  'err.offline': ['You are offline. Connect and tap Retry.', 'オフラインです。接続してから「再試行」をタップしてください。'],
  'err.cellular': [
    'Streaming on cellular is off. Turn it on in Settings or use Wi-Fi.',
    'モバイル通信での再生はオフになっています。設定でオンにするか、Wi-Fiに接続してください。',
  ],
  'err.circuit': ['{host} asked us to slow down. Paused for {time}.', '{host} から負荷を下げるよう求められたため、一時停止しています（残り {time}）。'],
  'err.circuitNoTime': ['{host} asked us to slow down. Paused for a while.', '{host} から負荷を下げるよう求められたため、しばらく一時停止しています。'],
  'err.budget': ['Daily request limit reached for {host}. Resets at {time}.', '{host} への本日のリクエスト上限に達しました。{time} にリセットされます。'],
  'err.retryReady': ['You can try again now.', '\u518d\u8a66\u884c\u3067\u304d\u307e\u3059\u3002'],
  'err.budgetMidnight': ['Daily request limit reached for {host}. Resets at midnight.', '{host} への本日のリクエスト上限に達しました。午前0時にリセットされます。'],
  'err.itemLimit': ['Too many requests for this item. Stopped to be safe.', 'この作品へのリクエストが多すぎるため、安全のため停止しました。'],
  'err.forbidden': ['Access denied.', 'アクセスが拒否されました。'],
  'err.gone': ['This item no longer exists.', 'この作品は削除されたか、見つかりません。'],
  'err.server': ['The server is having problems. Try later.', 'サーバーに問題が発生しています。しばらくしてからお試しください。'],
  'err.network': ['Network error. Check your connection.', '通信エラーです。接続を確認してください。'],
  'err.notAudio': [
    'Got a web page instead of audio. If on public Wi-Fi, sign in to it first.',
    '音声ではなくWebページが返されました。公共Wi-Fiの場合は、先にログインしてください。',
  ],
  'err.parse': ['This site changed; the adapter needs an update.', 'ページを読み取れませんでした。サイトの構成が変わった可能性があります。'],
  'err.catalog': ['Open this item from Browse to resolve it in the in-app browser.', 'この作品は「探す」から開いてください。'],
  'err.challenge': [
    'The site wants a quick browser check. Complete it yourself to continue.',
    'サイトの確認（Cloudflare）が必要です。続けるには確認を完了してください。',
  ],
  'err.player': ['The player could not start this track. Tap Retry.', 'この音声を再生できませんでした。「再試行」をタップしてください。'],
  'err.tooLarge': ['This page is too large for the app to show.', 'このページは大きすぎるため表示できません。'],
  'err.http': ['Request failed ({status}).', 'リクエストに失敗しました（{status}）。'],
  'err.aborted': ['Cancelled.', 'キャンセルしました。'],
  'err.waiting': ['Server asked to slow down — retrying in {time}', 'サーバーが混み合っています。{time} 後に再試行します'],
  completeCheck: ['Complete check', '確認する'],

  // Cloudflare check screen
  'check.title': ['Complete the check to continue', '続けるには確認を完了してください'],
  'check.reload': ['Reload', '再読み込み'],
  'check.slow': [
    'Still loading. If the check doesn’t appear, tap Reload.',
    'まだ読み込み中です。確認画面が出ない場合は「再読み込み」をタップしてください。',
  ],

  // Crash screen
  'crash.title': ['Something went wrong', '問題が発生しました'],
  'crash.retry': ['Try again', 'もう一度試す'],

  // Settings
  'backup.title': ["Local backup","ローカルバックアップ"],
  'backup.hint': ["Save your library, favourites, listening stats, and recommendations to Files. The backup includes your saved links and listening history.","ライブラリ、お気に入り、再生の記録、好みのデータを「ファイル」に保存できます。保存したリンクと再生履歴も含まれます。"],
  'backup.export': ["Export backup","バックアップを書き出す"],
  'backup.restore': ["Restore backup","バックアップを復元する"],
  'backup.exported': ["Backup saved","バックアップを保存しました"],
  'backup.exportError': ["Could not save the backup.","バックアップを保存できませんでした。"],
  'backup.confirm': ["Replace your current library?","現在のライブラリを置き換えますか？"],
  'backup.confirmBody': ["This backup contains {works} works and {lists} playlists. It will replace your library, favourites, listening stats, and recommendations. Onsei will restart.","このバックアップには作品が{works}件、プレイリストが{lists}件あります。ライブラリ、お気に入り、再生の記録、好みのデータを置き換えて、アプリを再起動します。"],
  'backup.invalid': ["This file could not be read as an Onsei backup.","このファイルはOnseiのバックアップとして読み込めませんでした。"],
  'backup.restoreError': ["Could not prepare the backup for restore.","復元の準備ができませんでした。"],
  'backup.restart': ["Close and reopen Onsei to finish restoring.","復元を完了するには、Onseiを閉じて開き直してください。"],
  'backup.restored': ["Backup restored","バックアップを復元しました"],
  'backup.startupError': ["Onsei could not finish checking or restoring the backup. Try again.","バックアップの確認または復元を完了できませんでした。もう一度お試しください。"],
  'set.language': ['Language', '言語'],
  'set.cellular': ['Stream on cellular', 'モバイル通信で再生'],
  'set.budget': ['Daily requests per site', 'サイトごとの1日のリクエスト数'],
  'set.budgetHint': ['Max {max}, min {min}', '最大 {max}・最小 {min}'],
  'set.censor': ['Thumbnail censor', '画像の表示'],
  'set.censorClear': ['Clear', 'そのまま表示'],
  'set.censorHidden': ['Hidden: images are not downloaded', '非表示（画像を読み込みません）'],
  'set.censorMosaic': ['Pixelated', 'モザイク'],
  'set.censorPeek': [' · long-press a thumbnail to peek', '・長押しで一時的に表示'],
  'set.showTags': ['Show tags', 'タグを表示'],
  'set.showTagsHint': ['Tags on the item screen. Circle and CV always show.', '作品ページのタグ。サークルとCVは常に表示されます。'],
  'set.dimFinished': ['Dim finished works', '聴いた作品を暗くする'],
  'set.dimFinishedHint': ['In Browse and lists, works you listened to the end look dimmer.', '「探す」と一覧で、最後まで聴いた作品を暗く表示します。'],
  'set.favourites': ['Favourites', 'お気に入り'],
  'set.resetTaste': ['Reset taste', '好みをリセット'],
  'set.resetTasteHint': ['Forgets what was learned from your listening. Favourites stay.', '再生から学んだ好みを消去します。お気に入りは残ります。'],
  'alert.resetTaste': ['Reset taste?', '好みをリセットしますか？'],
  'alert.resetTasteBody': [
    '“Based on your taste” starts over and finished works stop being dimmed. Favourites, playlists and resume positions stay.',
    '「あなたの好み」は最初からになり、聴いた作品の暗い表示も消えます。お気に入り・プレイリスト・再生位置は残ります。',
  ],
  'alert.resetTasteOk': ['Reset', 'リセット'],
  'set.clearImages': ['Clear image cache', '画像キャッシュを削除'],
  'set.clearImagesHint': ['iOS also clears it by itself when storage runs low', '空き容量が少なくなると、iOSも自動で削除します'],
  'set.clearPages': ['Clear saved pages', '保存したページを削除'],
  'set.clearPagesHint': [
    'If a page keeps showing an error, this makes the app load it fresh',
    'ページでエラーが続くときは、これで読み込み直せます',
  ],
  'set.paused': ['Paused sites', '一時停止中のサイト'],
  'set.none': ['None', 'なし'],
  'set.pausedUntil': ['{host} — until {time}', '{host}（{time} まで）'],
  'set.resetBreakers': ['Reset circuit breakers', '一時停止を解除'],
  'set.networkLog': ['Network log', '通信ログ'],
  'set.noRequests': ['No requests yet', 'まだリクエストはありません'],
  'alert.reset': ['Reset circuit breakers?', '一時停止を解除しますか？'],
  'alert.resetBody': [
    'Only do this if you are sure the server is fine again. Retrying a server that is limiting you can get you banned.',
    'サーバーが回復したと確信できる場合だけ解除してください。制限中のサーバーに繰り返しアクセスすると、アクセス禁止になることがあります。',
  ],
  'alert.resetOk': ['Reset', '解除'],
  'alert.clearPages': ['Clear saved pages?', '保存したページを削除しますか？'],
  'alert.clearPagesBody': [
    'Pages you opened are loaded from the site again the next time you open them, and are no longer readable offline until then. Your library is kept.',
    '次に開くときにサイトから読み込み直します。それまではオフラインで読めなくなります。ライブラリは残ります。',
  ],
  'alert.clearImages': ['Clear image cache?', '画像キャッシュを削除しますか？'],
  'alert.clearImagesBody': [
    'Thumbnails and description images are downloaded again the next time they are shown. Saved pages and your library are kept.',
    'サムネイルと説明の画像は、次に表示するときに読み込み直します。保存したページとライブラリは残ります。',
  ],
  'alert.clearOk': ['Clear', '削除'],

  // Library
  'lib.notLink': ['Not a link', 'リンクではありません'],
  'lib.notLinkBody': ['Paste an http(s) link to an MP3 or .m3u8 stream.', 'MP3 または .m3u8 の http(s) リンクを貼り付けてください。'],
  'lib.placeholder': ['Paste an audio link (.mp3 / .m3u8)', '音声リンクを貼り付け（.mp3 / .m3u8）'],
  'lib.add': ['Add', '追加'],
  'lib.empty': ['Nothing here yet.', 'まだ何もありません。'],
  'lib.remove': ['Remove?', '削除しますか？'],
  'lib.removeOk': ['Remove', '削除'],
  'lib.gone': ['Gone', '削除済み'],
  'lib.chapters': ['{n} chapters', '{n}チャプター'],

  // Playlists (D61)
  'pl.later': ['Listen later', 'あとで聴く'],
  'pl.recent': ['Recently played', '再生履歴'],
  'pl.count1': ['1 work', '1作品'],
  'pl.count': ['{n} works', '{n}作品'],
  'pl.new': ['New playlist', '新しいプレイリスト'],
  'pl.newTitle': ['New playlist', '新しいプレイリスト'],
  'pl.nameHint': ['Name', '名前'],
  'pl.create': ['Create', '作成'],
  'pl.rename': ['Rename', '名前を変更'],
  'pl.delete': ['Delete playlist', 'プレイリストを削除'],
  'pl.deleteAsk': ['Delete “{name}”?', '「{name}」を削除しますか？'],
  'pl.deleteBody': ['The works stay in your other playlists and keep their resume positions.', '作品はほかのプレイリストに残り、再生位置もそのままです。'],
  'pl.deleteOk': ['Delete', '削除'],
  'pl.removeAsk': ['Remove from this playlist?', 'このプレイリストから外しますか？'],
  'pl.removeRecentAsk': ['Remove from Recently played?', '再生履歴から削除しますか？'],
  'pl.removeOk': ['Remove', '外す'],
  'pl.empty': ['No works here yet. Add them with “Save” on a work’s page.', 'まだ作品がありません。作品ページの「保存」から追加できます。'],
  'pl.recentEmpty': ['Works you play show up here.', '再生した作品がここに表示されます。'],
  'pl.saveTo': ['Save to', '保存先'],
  'pl.sheetHint': ['Create playlists in the Library tab.', 'プレイリストは「ライブラリ」タブで作れます。'],
  'pl.options': ['Playlist options', 'プレイリストの操作'],
  'prog.track': ['Track {i}/{n} · ', 'トラック {i}/{n}・'],
  'prog.in': ['{time} in', '{time} まで再生'],
  'prog.finished': ['Finished', '再生完了'],
  'prog.tracks': ['{n} tracks', '{n}トラック'],
  'prog.left': ['{time} left', '残り {time}'],

  // Home (D76)
  'home.continue': ['Continue listening', '続きから聴く'],
  'home.picks': ['Picked for you', 'あなたへのおすすめ'],
  'home.fit': ['Fits your taste', '好みに合いそう'],
  'home.similar': ['Similar to works you listened to', '聴いた作品に近い'],
  'home.saved': ['Saved, not finished yet', '保存したまま'],
  'home.again': ['Listen again', 'もう一度聴く'],
  'home.opened': ['You looked at this before', '前に見た作品'],
  'home.cvs': ['Your voice actors', 'お気に入りの声優'],
  'home.empty': ['Works you play and save show up here.', '再生した作品や保存した作品がここに表示されます。'],
  'home.toBrowse': ['Find something', '作品を探す'],

  // Browse
  'browse.noSite': ['No site configured.', 'サイトが設定されていません。'],
  'browse.home': ['New', '新着'],
  'browse.search': ['Search works', '作品を検索'],
  'browse.tagLimit': ['Up to {n} tags per search.', 'タグは1回の検索で{n}つまでです。'],
  'sort.recent': ['Newest', '新着'],
  'sort.popular': ['Popular', '人気'],
  'sort.comments': ['Most comments', 'コメント数'],
  'sort.random': ['Random', 'ランダム'],
  'sort.oldest': ['Oldest', '古い順'],
  'sort.title': ['Title', 'タイトル順'],
  'period.recent': ['Recent', '最近'],
  'period.week': ['Week', '週'],
  'period.2_weeks': ['2 weeks', '2週間'],
  'period.month': ['Month', '月'],
  'period.6_months': ['6 months', '半年'],
  'period.year': ['Year', '年'],
  'period.all': ['All time', '全期間'],
  'browse.go': ['Search', '検索'],
  'browse.clear': ['Clear', 'クリア'],
  'browse.addTag': ['Add tag', 'タグを追加'],
  'browse.tip': [
    'Type to add tags (all must match) · -word excludes · long-press a tag on an item to add it',
    '入力してタグを追加（すべてに一致する作品）・「-語」で除外・作品ページのタグを長押しでも追加',
  ],
  'list.empty': ['Nothing here.', '作品がありません。'],

  // Favourites (Settings → Favourites)
  'fav.title': ['Favourites', 'お気に入り'],
  'fav.hint': ['Star voice actors, circles and tags on a work’s page.', '作品ページで声優・サークル・タグの☆をタップすると追加できます。'],
  'fav.cv': ['Voice actors', '声優'],
  'fav.circle': ['Circles', 'サークル'],
  'fav.tag': ['Tags', 'タグ'],
  'fav.none': ['None yet', 'まだありません'],
  'fav.count': ['{n}', '{n}件'],

  // Taste
  'taste.name': ['Based on your taste', 'あなたの好み'],
  // Listening stats (D70)
  'stats.title': ['Listening stats', '再生の記録'],
  'stats.strip': ['This week {week} · Today {today}', '今週 {week}・今日 {today}'],
  'stats.stripEmpty': ['Listening stats start when you play something', '再生すると記録が始まります'],
  'stats.today': ['Today', '今日'],
  'stats.week': ['This week', '今週'],
  'stats.month': ['This month', '今月'],
  'stats.all': ['All time', 'これまで'],
  'stats.days7': ['7 days', '7日'],
  'stats.days30': ['30 days', '30日'],
  'stats.finished': ['Finished', '聴き終えた作品'],
  'stats.finishedLine': ['{month} this month · {all} in all', '今月 {month}・合計 {all}'],
  'stats.topWorks': ['Most listened works', 'よく聴いた作品'],
  'stats.topCvs': ['Voice actors', '声優'],
  'stats.topCircles': ['Circles', 'サークル'],
  'stats.topTags': ['Tags', 'タグ'],
  'stats.none': ['Nothing yet', 'まだありません'],
  'stats.hint': [
    'Counts only time actually playing. Kept on your phone; nothing is sent anywhere. Voice actors, circles and tags are known for works whose page you opened.',
    '実際に再生した時間だけを数えます。この端末内だけに保存し、どこにも送信しません。声優・サークル・タグは作品ページを開いた作品だけわかります。',
  ],
  'stats.earlier': [
    'All time includes about {time} estimated from before stats started (how far you got in each work).',
    '「これまで」のうち約{time}は、記録を始める前の推定です（各作品をどこまで聴いたかから計算）。',
  ],
  'stats.tapBar': ['Tap a bar to see that day', '棒をタップするとその日の時間を表示'],
  'set.resetStats': ['Reset listening stats', '再生の記録をリセット'],
  'set.resetStatsHint': ['Clears time listened and finished counts.', '再生時間と聴き終えた数を消去します。'],
  'alert.resetStats': ['Reset listening stats?', '再生の記録をリセットしますか？'],
  'alert.resetStatsBody': ['All listening time and finished counts are cleared. Playlists, taste and resume positions stay.', '再生時間と聴き終えた数がすべて消えます。プレイリスト・好み・再生位置は残ります。'],
  'mini.track': ['Track {i}/{n}', 'トラック {i}/{n}'],
  'taste.empty': [
    'Fills up as you listen: works you finish, save and replay teach it what you like.',
    '聴くほど増えていきます。最後まで聴いた作品・保存した作品・聴き直した作品から好みを学びます。',
  ],
  'taste.hint': ['Updated on your phone from what you listen to. Nothing is sent anywhere.', '再生履歴からこの端末内で作っています。どこにも送信されません。'],

  // Item
  'item.circle': ['Circle', 'サークル'],
  'item.cv': ['CV', 'CV'],
  'item.tagAdded': ['Added “{tag}” to search. Open Browse to search.', '「{tag}」を検索に追加しました。「探す」で検索できます。'],
  'item.favAdd': ['Add to favourites', 'お気に入りに追加'],
  'item.favRemove': ['Remove from favourites', 'お気に入りから外す'],
  'item.moreTags': ['+{n} more', '他 {n} 件'],
  'item.tagHint': ['Tap a tag to see its works · long-press to add it to search', 'タップでタグの作品一覧・長押しで検索に追加'],
  'item.play': ['Play', '再生'],
  'item.inLibrary': ['Saved', '保存済み'],
  'item.addToLibrary': ['Save', '保存'],
  'item.description': ['Description', '作品説明'],
  'item.chapters': ['Chapters', 'チャプター'],
  'item.comments': ['Comments', 'コメント'],
  'item.noChapters': ['No chapters on the page. Plays as one track.', 'チャプター情報はありません。1つのトラックとして再生します。'],
  fullTrack: ['Full track', '全編'],

  // Description, comments, gallery, images
  'desc.showAll': ['Show full description', '説明をすべて表示'],
  'desc.image': [' (1 image)', '（画像 1 枚）'],
  'desc.images': [' ({n} images)', '（画像 {n} 枚）'],
  'com.none': ['No comments.', 'コメントはありません。'],
  'com.older': ['Older comments', '以前のコメント'],
  'gal.hint': ['Pinch to zoom · swipe down to close', 'ピンチで拡大・下にスワイプで閉じる'],
  'img.failed': ['Image didn’t load\nTap to retry', '画像を読み込めませんでした\nタップで再試行'],

  // Offline note
  'off.note': ['Offline. Showing the copy saved {ago}.', 'オフラインです。保存したページ（{ago}）を表示しています。'],
  'off.earlier': ['earlier', '以前'],
  'ago.now': ['just now', 'たった今'],
  'ago.min': ['{n} min ago', '{n}分前'],
  'ago.h': ['{n} h ago', '{n}時間前'],
  'ago.days': ['{n} days ago', '{n}日前'],

  // Player and mini player
  'player.title': ['Now playing', '再生中'],
  'player.missing': ['This work is no longer in your library.', 'この作品はライブラリにありません。'],
  'player.more': ['More', 'その他'],
  'player.openWork': ['Open the work’s page', '作品ページを開く'],
  'player.tracks': ['Tracks', 'トラック'],
  'item.allTracks': ['Show all {n} tracks', '{n}トラックをすべて表示'],
  'mini.stopped': ['Playback stopped. Tap to retry', '再生が停止しました。タップで再試行'],
  'mini.playing': ['Playing', '再生中'],
  'mini.paused': ['Paused', '一時停止中'],
  'mini.pause': ['Pause', '一時停止'],
  'mini.play': ['Play', '再生'],
  'mini.previous': ['Previous track', '前のトラック'],
  'mini.next': ['Next track', '次のトラック'],
  'mini.now': ['Now playing: {title}', '再生中：{title}'],

  // Sleep timer
  'sleep.title': ['Sleep timer', 'スリープタイマー'],
  'sleep.hint': ['Fades out, then pauses.', '音量を下げてから一時停止します。'],
  'sleep.min': ['{n} min', '{n}分'],
  'sleep.h': ['{n} h', '{n}時間'],
  'sleep.chapterEnd': ['End of this chapter', 'このチャプターの終わり'],
  'sleep.trackEnd': ['End of the track', 'トラックの終わり'],
  'sleep.off': ['Turn off', 'オフにする'],
  'sleep.atChapter': ['Sleep at chapter end', 'チャプター終了で停止'],
  'sleep.atChapterIn': ['Sleep at chapter end · {time}', 'チャプター終了で停止・{time}'],
  'sleep.in': ['Sleep in {time}', '{time} 後に停止'],
  'sleep.on': ['Sleep timer on', 'スリープタイマー作動中'],
} as const satisfies Record<string, readonly [string, string]>;

export type TextKey = keyof typeof S;

let lang: Lang = 'ja';
const listeners = new Set<() => void>();

export function setLang(l: Lang): void {
  if (l === lang) return;
  lang = l;
  listeners.forEach((f) => f());
}
export const getLang = (): Lang => lang;

/** BCP 47 locale for dates and times in the current language. */
export const locale = (): string => (lang === 'ja' ? 'ja-JP' : 'en-US');

export function t(key: TextKey, vars?: Record<string, string | number>): string {
  const text: string = S[key][lang === 'ja' ? 1 : 0];
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

/** Re-renders the component when the language changes; returns t. */
export function useT(): typeof t {
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => {
        listeners.delete(f);
      };
    },
    getLang,
  );
  return t;
}

/** For tests: every key, both languages. */
export const allTexts = S;
