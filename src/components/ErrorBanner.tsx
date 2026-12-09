import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppError } from '../errors';
import { c, radius } from '../theme';

const fmtLeft = (until: number) => {
  const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Plain-language text for every error kind. */
export function messageFor(e: AppError): string {
  const until = e.info.until;
  switch (e.kind) {
    case 'offline':
      return 'You are offline. Connect and tap Retry.';
    case 'cellular':
      return 'Streaming on cellular is off. Turn it on in Settings or use Wi-Fi.';
    case 'circuit':
      return `${e.info.host} asked us to slow down. Paused for ${until ? fmtLeft(until) : 'a while'}.`;
    case 'budget':
      return `Daily request limit reached for ${e.info.host}. Resets at ${until ? new Date(until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'midnight'}.`;
    case 'itemLimit':
      return 'Too many requests for this item. Stopped to be safe.';
    case 'forbidden':
      return 'Access denied.';
    case 'gone':
      return 'This item no longer exists.';
    case 'server':
      return 'The server is having problems. Try later.';
    case 'network':
      return 'Network error. Check your connection.';
    case 'notAudio':
      return 'Got a web page instead of audio. If on public Wi-Fi, sign in to it first.';
    case 'parse':
      // The message says which part was missing, e.g. "(no audio link on the item page)".
      return e.message || 'This site changed; the adapter needs an update.';
    case 'catalog':
      return 'Open this item from Browse to resolve it in the in-app browser.';
    case 'challenge':
      return 'The site wants a quick browser check. Complete it yourself to continue.';
    case 'player':
      return 'The player could not start this track. Tap Retry.';
    case 'http':
      return e.info.status === 413
        ? "This page is too large for the app to show."
        : `Request failed (${e.info.status}).`;
    default:
      return e.message;
  }
}

export function ErrorBanner({ error, waitingUntil, onRetry, onCancel, onCheck }: {
  error: AppError | null;
  waitingUntil?: number | null;
  onRetry?: () => void;
  onCancel?: () => void;
  /** Open the in-app browser for a Cloudflare check (person-driven, never automatic). */
  onCheck?: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const live = waitingUntil || (error?.kind === 'circuit' ? error.info.until : null);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);

  if (waitingUntil && waitingUntil > now) {
    return (
      <View style={s.box}>
        <Text style={s.text}>Server asked to slow down — retrying in {fmtLeft(waitingUntil)}</Text>
        {onCancel && (
          <Pressable onPress={onCancel} hitSlop={8}>
            <Text style={s.action}>Cancel</Text>
          </Pressable>
        )}
      </View>
    );
  }
  if (!error) return null;
  // No Retry button while blocked: retrying is exactly what a ban looks like.
  const canRetry = onRetry && !['circuit', 'budget', 'gone', 'parse', 'catalog', 'itemLimit', 'challenge'].includes(error.kind);
  return (
    <View style={s.box}>
      <Text style={s.text}>{messageFor(error)}</Text>
      {error.kind === 'challenge' && onCheck && (
        <Pressable onPress={onCheck} hitSlop={8}>
          <Text style={s.action}>Complete check</Text>
        </Pressable>
      )}
      {canRetry && (
        <Pressable onPress={onRetry} hitSlop={8}>
          <Text style={s.action}>Retry</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: c.raised,
    borderColor: c.border,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius,
    padding: 12,
  },
  text: { color: c.text, flex: 1, fontSize: 14, lineHeight: 19 },
  action: { color: c.accent, fontWeight: '600' },
});
