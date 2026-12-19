import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppError } from '../errors';
import { c, outline, radius } from '../theme';
import { getLang, locale, t, useT } from '../i18n';

const fmtLeft = (until: number) => {
  const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Plain-language text for every error kind. */
export function messageFor(e: AppError): string {
  const until = e.info.until;
  const host = e.info.host ?? '';
  switch (e.kind) {
    case 'offline':
      return t('err.offline');
    case 'cellular':
      return t('err.cellular');
    case 'circuit':
      return until ? t('err.circuit', { host, time: fmtLeft(until) }) : t('err.circuitNoTime', { host });
    case 'budget':
      return until
        ? t('err.budget', { host, time: new Date(until).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) })
        : t('err.budgetMidnight', { host });
    case 'itemLimit':
      return t('err.itemLimit');
    case 'forbidden':
      return t('err.forbidden');
    case 'gone':
      return t('err.gone');
    case 'server':
      return t('err.server');
    case 'network':
      return t('err.network');
    case 'notAudio':
      return t('err.notAudio');
    case 'parse':
      // The English message says which part was missing, e.g. "(no audio link on the item page)":
      // kept as a second line so a report can name it.
      if (getLang() === 'en') return e.message || t('err.parse');
      return e.message ? `${t('err.parse')}\n${e.message}` : t('err.parse');
    case 'catalog':
      return t('err.catalog');
    case 'challenge':
      return t('err.challenge');
    case 'player':
      return t('err.player');
    case 'http':
      return e.info.status === 413 ? t('err.tooLarge') : t('err.http', { status: e.info.status ?? '?' });
    case 'aborted':
      return t('err.aborted');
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
  useT();
  const [now, setNow] = useState(() => Date.now());
  const limitError = error?.kind === 'circuit' || error?.kind === 'budget';
  const deadline = limitError ? error.info.until : undefined;
  const limitExpired = deadline != null && deadline <= now;
  const live = (waitingUntil != null && waitingUntil > now) || (deadline != null && deadline > now);
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [live]);

  if (waitingUntil && waitingUntil > now) {
    return (
      <View style={s.box}>
        <Text style={s.text}>{t('err.waiting', { time: fmtLeft(waitingUntil) })}</Text>
        {onCancel && (
          <Pressable onPress={onCancel} hitSlop={8}>
            <Text style={s.action}>{t('cancel')}</Text>
          </Pressable>
        )}
      </View>
    );
  }
  if (!error) return null;
  // Re-enable the manual action once the wait ends. The network client still checks each request.
  const canRetry = onRetry && (limitError ? limitExpired : !['gone', 'parse', 'catalog', 'itemLimit', 'challenge'].includes(error.kind));
  return (
    <View style={s.box}>
      <Text style={s.text}>{limitExpired ? t('err.retryReady') : messageFor(error)}</Text>
      {error.kind === 'challenge' && onCheck && (
        <Pressable onPress={onCheck} hitSlop={8}>
          <Text style={s.action}>{t('completeCheck')}</Text>
        </Pressable>
      )}
      {canRetry && (
        <Pressable onPress={onRetry} hitSlop={8}>
          <Text style={s.action}>{t('retry')}</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  box: {
    ...outline,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: c.raised,
    borderRadius: radius,
    padding: 12,
  },
  text: { color: c.text, flex: 1, fontSize: 14, lineHeight: 19 },
  action: { color: c.accent, fontWeight: '600' },
});
