import Constants from 'expo-constants';

/** One honest, fixed User-Agent. Never rotated (CLAUDE.md rule 7, D13). */
export const USER_AGENT = `Onsei/${Constants.expoConfig?.version ?? '1.0.0'} (iOS; personal audio player)`;

/**
 * Headers for both metadata requests and the native audio stream, so they look like one client.
 * Cookies are only sent to hosts the adapter lists.
 */
export function buildHeaders(
  url: string,
  extra: Record<string, string> = {},
  cookie?: { value: string; hosts: string[] },
): Record<string, string> {
  const h: Record<string, string> = { 'User-Agent': USER_AGENT, ...extra };
  if (cookie) {
    const host = new URL(url).hostname.toLowerCase();
    if (cookie.hosts.some((c) => host === c || host.endsWith(`.${c}`))) h.Cookie = cookie.value;
  }
  return h;
}
