// One WebView for the whole app (CLAUDE.md 5.4). Hidden unless the person is completing a
// Cloudflare check. It loads site pages for siteNet via the bridge; it never solves anything,
// and its cookies never leave it.

import { type ComponentType, type Ref, useEffect, useRef, useState } from 'react';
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
import { PAGE_SCRIPT, allowNavigation, isChallengeTitle } from './bridge';
import { bridge, cancelCheck, catalogAdapter, useCheck } from './index';

// The package's class typings collapse to `never` under React 19 types; this is the same component.
type WebViewHandle = { injectJavaScript(js: string): void; reload(): void };
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebViewHandle> }>;

const BLANK = { html: '<html><body></body></html>' };
const allowedHosts = catalogAdapter?.catalog.allowedHosts ?? [];

export function SiteWebView() {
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
  const insets = useSafeAreaInsets();
  // Default-deny: while the check screen is open, a native black cover sits OVER the WebView and
  // is lifted ONLY while the WebView positively holds a Cloudflare check page. Any other page (the
  // site, its ads, an error page, a page that's still loading) stays covered: no timeout or error
  // ever reveals it. The page itself is never touched.
  const [checkOnScreen, setCheckOnScreen] = useState(false);
  const [slow, setSlow] = useState(false);
  useEffect(
    () =>
      bridge.subscribe(() => {
        // Uncover when a loaded page is read as a check; re-cover when it's read as a site page.
        if (bridge.onChallenge) setCheckOnScreen(true);
        else if (bridge.onSite) setCheckOnScreen(false);
      }),
    [],
  );
  const covered = !checkOnScreen;
  useEffect(() => {
    if (!check.visible || !covered) return;
    // Nothing is revealed after a wait; only a native note so nobody is stuck wondering.
    const t = setTimeout(() => setSlow(true), 20_000);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [check.visible, covered]);
  const onTitle = (title: string | undefined) => {
    if (isChallengeTitle(title)) setCheckOnScreen(true);
    else if (title) setCheckOnScreen(false);
  };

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
          <Text style={s.barText}>Complete the check to continue</Text>
          <Pressable onPress={cancelCheck} hitSlop={10}>
            <Text style={s.cancel}>Cancel</Text>
          </Pressable>
        </View>
      )}
      <View style={{ flex: 1 }}>
      <WebView
        ref={ref}
        source={src ? { uri: src } : BLANK}
        style={{ flex: 1, backgroundColor: c.bg }}
        originWhitelist={['https://*', 'about:*']}
        onShouldStartLoadWithRequest={onShouldStart}
        javaScriptCanOpenWindowsAutomatically={false}
        setSupportMultipleWindows={false}
        mediaPlaybackRequiresUserAction
        allowsInlineMediaPlayback={false}
        allowsBackForwardNavigationGestures={false}
        onMessage={(e: WebViewMessageEvent) => bridge.onMessage(e.nativeEvent.data)}
        onLoadStart={() => {
          // Every new document starts covered: the site after a pass, or the check again.
          setCheckOnScreen(false);
        }}
        // The check page must show as soon as it starts loading (it can keep loading for a long
        // time): uncover the moment iOS reports its title, without waiting for load end.
        onLoadProgress={(e) => onTitle(e.nativeEvent.title)}
        onNavigationStateChange={(e) => onTitle(e.title)}
        onLoadEnd={(e: WebViewNavigationEvent | WebViewErrorEvent) => {
          const url = e.nativeEvent.url ?? '';
          if (!url || url === 'about:blank') return;
          loaded.current = true;
          ref.current?.injectJavaScript(PAGE_SCRIPT);
        }}
        onHttpError={(e: WebViewHttpErrorEvent) => bridge.onHttpError(e.nativeEvent.statusCode)}
        onError={(e: WebViewErrorEvent) => {
          setCheckOnScreen(false);
          bridge.onLoadFailed(e.nativeEvent.description || 'Page failed to load');
        }}
        onContentProcessDidTerminate={() => {
          setCheckOnScreen(false);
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
            {slow ? 'Still waiting for the check. Tap Cancel and try again.' : 'Loading…'}
          </Text>
        </View>
      )}
      </View>
    </View>
  );
}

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
});
