// Comments on an item page, like the site: the newest comment page comes with the item page
// (no extra request). Older pages load only when the person taps "Older comments": one page
// request per tap, through siteNet (limiter, budget, breaker, cache), never automatically.

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppError, isAppError } from '../errors';
import { type CatalogComments, completeCheckThenRetry, loadComments } from '../store/catalog';
import { c, radius } from '../theme';
import { ErrorBanner } from './ErrorBanner';
import { locale, useT } from '../i18n';

const fmtDate = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' });
};

export function Comments({ initial }: { initial: CatalogComments }) {
  const t = useT();
  const [items, setItems] = useState(initial.items);
  const [olderUrl, setOlderUrl] = useState(initial.olderUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), []);

  const loadOlder = async () => {
    if (!olderUrl || busy) return;
    const c2 = new AbortController();
    ctrl.current = c2;
    setBusy(true);
    setError(null);
    try {
      const page = await loadComments(olderUrl, { signal: c2.signal });
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...page.items.filter((x) => !seen.has(x.id))];
      });
      // Stop if the site points back at a page we already showed.
      setOlderUrl(page.olderUrl && page.olderUrl !== olderUrl ? page.olderUrl : undefined);
    } catch (e) {
      if (!(isAppError(e) && e.kind === 'aborted')) setError(isAppError(e) ? e : new AppError('network', String(e)));
    } finally {
      if (ctrl.current === c2) ctrl.current = null;
      setBusy(false);
    }
  };

  const check = () => {
    if (!error) return;
    completeCheckThenRetry(error, loadOlder).catch((e) => {
      if (isAppError(e) && e.kind !== 'aborted') setError(e);
    });
  };

  if (items.length === 0 && !olderUrl) return <Text style={s.hint}>{t('com.none')}</Text>;

  return (
    <View>
      {items.map((cm) => (
        <View key={cm.id} style={[s.comment, { marginLeft: Math.min(cm.depth - 1, 3) * 16 }, cm.depth > 1 && s.reply]}>
          <View style={s.head}>
            <Text style={s.author} numberOfLines={1}>
              {cm.author}
            </Text>
            <Text style={s.date}>{fmtDate(cm.date)}</Text>
          </View>
          <Text style={s.text} selectable>
            {cm.text}
          </Text>
        </View>
      ))}

      {error ? (
        <View style={{ marginTop: 10 }}>
          <ErrorBanner error={error} onRetry={loadOlder} onCheck={check} />
        </View>
      ) : null}

      {olderUrl ? (
        <Pressable style={[s.more, busy && { opacity: 0.6 }]} onPress={loadOlder} disabled={busy}>
          {busy ? <ActivityIndicator color={c.muted} /> : <Text style={s.moreText}>{t('com.older')}</Text>}
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  comment: { paddingVertical: 10, borderBottomColor: c.border, borderBottomWidth: StyleSheet.hairlineWidth },
  reply: { borderLeftColor: c.border, borderLeftWidth: 2, paddingLeft: 10 },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginBottom: 4 },
  author: { color: c.text, fontWeight: '600', fontSize: 13, flexShrink: 1 },
  date: { color: c.faint, fontSize: 12 },
  text: { color: c.accent, fontSize: 14, lineHeight: 20 },
  hint: { color: c.faint, fontSize: 13 },
  more: { marginTop: 12, height: 44, borderRadius: radius, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center' },
  moreText: { color: c.text, fontSize: 14 },
});
