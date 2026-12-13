// One WebView for the whole app (CLAUDE.md 5.4). Hidden unless the person is completing a
// Cloudflare check. It loads site pages for siteNet via the bridge; it never solves anything,
// and its cookies never leave it.

import { type ComponentType, type Ref, memo, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView as RNWebView, type WebViewProps } from 'react-native-webview';
import type {
  ShouldStartLoadRequest,
  WebViewErrorEvent,
  WebViewHttpErrorEvent,
  WebViewMessageEvent,
  WebViewNavigationEvent,
} from 'react-native-webview/lib/WebViewTypes';
import { c, pad } from '../theme';
import { PAGE_SCRIPT, allowNavigation, createCoverState, isChallengeTitle } from './bridge';
import { bridge, cancelCheck, catalogAdapter, reloadCheck, useCheck } from './index';
import { useT } from '../i18n';

// The package's class typings collapse to `never` under React 19 types; this is the same component.
type WebViewHandle = { injectJavaScript(js: string): void; reload(): void };
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebViewHandle> }>;

const BLANK = { html: '<html><body></body></html>' };
const allowedHosts = catalogAdapter?.catalog.allowedHosts ?? [];

/**
 * Memoised (no props): the root layout re-renders on every navigation and when playback starts or
 * stops (mini player, D67); none of that may reach the WebView. It re-renders only from its own
 * state and hooks, exactly as before.
 */
export const SiteWebView = memo(function SiteWebView() {
  const ref = useRef<WebViewHandle>(null);
  // null = blank page. Never pass `about:blank` as a uri: react-native-webview treats any
  // host-less URL as a file and WKWebView throws ("about:blank is not a file URL"), killing the app.
  const [src, setSrcState] = useState<string | null>(null);
  const srcRef = useRef<string | null>(null);
  const setSrc = (u: string | null) => {
    srcRef.current = u;
    setSrcState(u);
  };
  const loaded = useRef(false);
  const check = useCheck();
  const t = useT();
  const insets = useSafeAreaInsets();
  // Default-deny (D54): while the check screen is open, a native black cover sits OVER the WebView
  // and is lifted ONLY on a fresh report that the current document is a Cloudflare check (rules
  // and stale-title handling in createCoverState). No timeout or error ever reveals the site.
  const cover = useRef(createCoverState()).current;
  const [checkOnScreen, setCheckOnScreen] = useState(false);
  const sync = () => setCheckOnScreen(cover.checkOnScreen);
  const covered = !checkOnScreen;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!check.visible || !covered) return;
    // Nothing is revealed after a wait; only a native note so nobody is stuck wondering.
    const t = setTimeout(() => setSlow(true), 20_000);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [check.visible, covered]);

  useEffect(() => {
    if (!catalogAdapter) return;
    bridge.register({
      navigate(url) {
        if (!loaded.current) {
          // Same URL as the failed first attempt: a state update would be a no-op, so reload.
          if (srcRef.current === url) ref.current?.reload();
          else setSrc(url);
        } else ref.current?.injectJavaScript(`window.location.assign(${JSON.stringify(url)});true;`);
      },
      inject(js) {
        ref.current?.injectJavaScript(js);
      },
    });
    return () => bridge.register(null);
  }, []);

  if (!catalogAdapter) return null;

  const onShouldStart = (req: ShouldStartLoadRequest) => allowNavigation(req.url, req.isTopFrame !== false, allowedHosts);

  return (
    <View style={check.visible ? s.overlay : s.hidden} pointerEvents={check.visible ? 'auto' : 'none'}>
      {check.visible && (
        <View style={[s.bar, { paddingTop: insets.top + 8 }]}>
          <Text style={s.barText}>{t('check.title')}</Text>
          {/* Loads the check again (one request, through the limits), only when tapped (D58). */}
          <Pressable onPress={() => void reloadCheck()} disabled={check.reloading} hitSlop={10}>
            <Text style={[s.cancel, check.reloading && s.dim]}>{t('check.reload')}</Text>
          </Pressable>
          <Pressable onPress={cancelCheck} hitSlop={10}>
            <Text style={s.cancel}>{t('cancel')}</Text>
          </Pressable>
        </View>
      )}
      <View style={{ flex: 1 }}>
      <WebView
        ref={ref}
        source={src ? { uri: src } : BLANK}
        style={{ flex: 1, backgroundColor: c.bg }}
        // '*' so EVERY request reaches onShouldStart. With a narrower list, the library itself
        // sends any non-matching URL (itms-apps://, http://, app schemes) to Linking.openURL, i.e.
        // an ad could open the App Store or Safari without our guard ever seeing it.
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={onShouldStart}
        javaScriptCanOpenWindowsAutomatically={false}
        // Pop-ups: with a handler set, iOS CANCELS every new-window request (window.open, target
        // _blank, ad pop-unders), even ones from a tap. Without one, react-native-webview would
        // load the pop-up's URL in this same WebView. The handler deliberately does nothing.
        onOpenWindow={() => undefined}
        // Long-press on a link would otherwise show a live preview of the target page with
        // "Open in Safari"/"Open Link" actions (on by default in the native view).
        allowsLinkPreview={false}
        setSupportMultipleWindows={false}
        mediaPlaybackRequiresUserAction
        allowsInlineMediaPlayback={false}
        allowsBackForwardNavigationGestures={false}
        onMessage={(e: WebViewMessageEvent) => {
          const page = bridge.onMessage(e.nativeEvent.data);
          // A page read at load end: uncover if it's the check (by its HTML or its title).
          if (page) {
            cover.report(page.title, page.challenge || isChallengeTitle(page.title));
            sync();
          }
        }}
        onLoadStart={(e: WebViewNavigationEvent) => {
          // Every new document starts covered: the site after a pass, or the check again.
          cover.loadStart(e.nativeEvent.url ?? '');
          sync();
        }}
        // The check page must show as soon as it starts loading (it can keep loading for a long
        // time): uncover the moment iOS reports its title, without waiting for load end.
        onLoadProgress={(e) => {
          cover.report(e.nativeEvent.title);
          sync();
        }}
        onNavigationStateChange={(e) => {
          cover.report(e.title);
          sync();
        }}
        onLoadEnd={(e: WebViewNavigationEvent | WebViewErrorEvent) => {
          // A successful load end is the new document for certain: its title is fresh.
          if ('code' in e.nativeEvent) cover.fail();
          else cover.loadEnd(e.nativeEvent.url ?? '', e.nativeEvent.title);
          sync();
          const url = e.nativeEvent.url ?? '';
          if (!url || url === 'about:blank') return;
          loaded.current = true;
          ref.current?.injectJavaScript(PAGE_SCRIPT);
        }}
        onHttpError={(e: WebViewHttpErrorEvent) => bridge.onHttpError(e.nativeEvent.statusCode)}
        onError={(e: WebViewErrorEvent) => {
          cover.fail();
          sync();
          bridge.onLoadFailed(e.nativeEvent.description || 'Page failed to load');
        }}
        onContentProcessDidTerminate={() => {
          cover.fail();
          sync();
          loaded.current = false;
          bridge.onLoadFailed('In-app browser stopped');
          setSrc(null);
        }}
      />
      {check.visible && covered && (
        // Catches every touch, so nothing on a covered page can be tapped through it.
        <View style={s.cover} pointerEvents="auto">
          <ActivityIndicator color={c.muted} />
          <Text style={s.coverText}>
            {slow ? t('check.slow') : t('loading')}
          </Text>
        </View>
      )}
      </View>
    </View>
  );
});

const s = StyleSheet.create({
  // Kept 1×1 and transparent instead of unmounted, so its session (and the check) survives.
  hidden: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0.01 },
  overlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: c.bg, zIndex: 100 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: pad,
    paddingBottom: 10,
    backgroundColor: c.surface,
    borderBottomColor: c.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  barText: { color: c.text, fontSize: 15, flex: 1 },
  cover: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: 10 },
  coverText: { color: c.muted, fontSize: 13 },
  cancel: { color: c.accent, fontWeight: '600', marginLeft: 12 },
  dim: { color: c.faint },
});
