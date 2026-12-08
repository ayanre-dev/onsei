import type { NetClient, LoadSession } from '../net/client';
import type { Policy } from '../net/defaults';
import type { Chapter } from '../types';

export type AdapterPolicy = Policy;

export interface ResolvedItem {
  title: string;
  mediaUrl: string;
  chapters?: Chapter[];
  expiresAt?: number;
}

export interface ResolveContext {
  net: NetClient;
  session: LoadSession;
  /** True when re-resolving an expired signed URL: skip the page cache. */
  bypassCache: boolean;
}

export interface SiteAdapter {
  id: string;
  matches(url: string): boolean;
  /** Merged with defaults; can only be stricter. */
  policy: Partial<Policy>;
  /** At most one page request (+ one optional JSON request), always through ctx.net. */
  resolve(url: string, ctx: ResolveContext): Promise<ResolvedItem>;
  headers?(): Record<string, string>;
  /** Hosts allowed to receive this adapter's Cookie header. */
  cookieHosts?: string[];
  needsWebLogin?: boolean;
}
