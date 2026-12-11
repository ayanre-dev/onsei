// The catalog site's bridge, its WebView-backed NetClient, and the Cloudflare-check overlay state.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { adapters } from '../adapters/registry';
import type { SiteAdapter, SiteCatalog } from '../adapters/types';
import { aborted, AppError } from '../errors';
import { createNetClient } from '../net/client';
import { REQUEST_TIMEOUT_MS } from '../net/defaults';
import { connectivity, wireWake } from '../net';
import { prefixedKV } from '../net/persist';
import { settings } from '../store/settings';
import { createBridge } from './bridge';

type CatalogAdapter = SiteAdapter & { catalog: SiteCatalog };

/** The one site that has a native catalog (CLAUDE.md M5). */
export const catalogAdapter: CatalogAdapter | null =
  (adapters.find((a) => a.catalog) as CatalogAdapter | undefined) ?? null;

export const bridge = createBridge({
  allowedHosts: catalogAdapter?.catalog.allowedHosts ?? [],
  compact: catalogAdapter?.catalog.compactPage,
});

/**
 * Pages are fetched by the WebView, but through the same pipeline as everything else.
 * Separate persisted keys (`onsei:site:net:*`) so the two clients never overwrite each other.
 * Cellular: the "Stream on cellular" switch is about audio; small pages are allowed.
 */
export const siteNet = createNetClient({
  fetch: bridge.webviewFetch,
  kv: prefixedKV(AsyncStorage, 'site'),
  connectivity,
  allowCellular: () => true,
  userBudget: () => settings.get().dailyBudget,
});
wireWake(siteNet);

// ---- Cloudflare check overlay -------------------------------------------------------------

interface CheckState {
  visible: boolean;
  url: string | null;
  /** A Reload the person tapped is on its way (button disabled meanwhile). */
  reloading: boolean;
}
let check: CheckState = { visible: false, url: null, reloading: false };
const checkListeners = new Set<() => void>();
const setCheck = (p: Partial<CheckState>) => {
  check = { ...check, ...p };
  checkListeners.forEach((l) => l());
};
export const checkStore = {
  get: () => check,
  subscribe(l: () => void) {
    checkListeners.add(l);
    return () => {
      checkListeners.delete(l);
    };
  },
};
export const useCheck = () => useSyncExternalStore(checkStore.subscribe, checkStore.get);

let waiting: { resolve: () => void; reject: (e: AppError) => void } | null = null;

function finish(ok: boolean, error?: AppError) {
  const w = waiting;
  waiting = null;
  setCheck({ visible: false, url: null, reloading: false });
  if (!w) return;
  if (ok) w.resolve();
  else w.reject(error ?? aborted());
}

// When a normal site page loads while the check is showing, the person got through it.
bridge.subscribe(() => {
  if (check.visible && bridge.onSite && !bridge.onChallenge) finish(true);
});

/**
 * One top-frame load of the page in the in-app browser, through siteNet's pipeline (breaker,
 * budget, 3 s limiter, log). Resolves when the browser reports the next page (or after 15 s).
 */
/** The check's queued load; cancelling the check drops it before it is sent. */
let checkNav: AbortController | null = null;

function navigateForCheck(url: string): Promise<void> {
  checkNav?.abort();
  const ctrl = new AbortController();
  checkNav = ctrl;
  return siteNet.external(url, { policy: catalogAdapter?.policy, signal: ctrl.signal }, () =>
    new Promise<void>((resolve) => {
      const stop = bridge.subscribe(() => {
        stop();
        clearTimeout(t);
        resolve();
      });
      const t = setTimeout(() => {
        stop();
        resolve();
      }, REQUEST_TIMEOUT_MS);
      bridge.navigateVisible(url);
    }),
  );
}

/**
 * Show the in-app browser so the person can complete the check themselves. Resolves once a
 * normal page has loaded; the caller then retries its action ONCE. Only ever called from a tap.
 * Every open loads the page fresh (one governed navigation, D58): a check that got stuck before
 * is never shown again.
 */
export async function openCheck(url: string): Promise<void> {
  if (waiting) finish(false);
  const done = new Promise<void>((resolve, reject) => {
    waiting = { resolve, reject };
  });
  setCheck({ visible: true, url, reloading: false });
  try {
    await navigateForCheck(url);
  } catch (e) {
    // Breaker open, budget used up, offline…: close the check and say why.
    if (check.visible && check.url === url) finish(false, e instanceof AppError ? e : aborted());
  }
  return done;
}

/**
 * "Reload" on the check screen: load the page again (one governed navigation), for a check that
 * hangs. Only from a tap, ignored while one is already on its way. Never automatic.
 */
export async function reloadCheck(): Promise<void> {
  if (!check.visible || !check.url || check.reloading) return;
  const url = check.url;
  setCheck({ reloading: true });
  try {
    await navigateForCheck(url);
  } catch (e) {
    if (check.visible && check.url === url) finish(false, e instanceof AppError ? e : aborted());
    return;
  }
  if (check.visible && check.url === url) setCheck({ reloading: false });
}

/** The person closed the check without finishing it. */
export function cancelCheck(): void {
  // A load still waiting for its turn is not sent at all.
  checkNav?.abort();
  checkNav = null;
  finish(false);
}
