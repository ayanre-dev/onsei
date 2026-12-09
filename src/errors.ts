// Every failure the app can show maps to one of these. ErrorBanner turns `kind` into a message.

export type ErrorKind =
  | 'offline'
  | 'cellular'
  | 'circuit'
  | 'budget'
  | 'itemLimit'
  | 'forbidden'
  | 'gone'
  | 'server'
  | 'network'
  | 'notAudio'
  | 'http'
  | 'parse'
  | 'catalog'
  | 'challenge'
  | 'player'
  | 'aborted';

export class AppError extends Error {
  constructor(
    public readonly kind: ErrorKind,
    message: string,
    public readonly info: { host?: string; until?: number; status?: number; url?: string } = {},
  ) {
    super(message);
    this.name = `AppError(${kind})`;
  }
}

/** The native player rejected the track (not a network response). */
export const playerError = (detail: string) => new AppError('player', `The player could not start this track: ${detail}`);

export const offline = () => new AppError('offline', 'You are offline.');
export const cellularDisabled = () =>
  new AppError('cellular', 'Streaming on cellular is turned off in Settings.');
export const circuitOpen = (host: string, until: number) =>
  new AppError('circuit', `${host} is paused to avoid overloading it.`, { host, until });
export const budgetExceeded = (host: string, until: number) =>
  new AppError('budget', `Daily request limit reached for ${host}.`, { host, until });
export const itemLimit = () =>
  new AppError('itemLimit', 'Too many requests for one item; stopped.');
export const forbidden = (host: string, status: number) =>
  new AppError('forbidden', 'Access denied.', { host, status });
export const gone = (host: string, status: number) =>
  new AppError('gone', 'This item no longer exists.', { host, status });
export const serverError = (host: string, status: number) =>
  new AppError('server', 'The server is having problems.', { host, status });
export const networkError = (host: string) =>
  new AppError('network', 'Network error.', { host });
export const notAudio = (host: string) =>
  new AppError('notAudio', 'Got a web page instead of audio.', { host });
export const httpError = (host: string, status: number) =>
  new AppError('http', `Request failed (${status}).`, { host, status });
export const parseError = (msg: string) => new AppError('parse', msg);
export const catalogRequiresWebView = () =>
  new AppError('catalog', 'Open this item from Browse to resolve it in the in-app browser.');
/** Cloudflare bot check. Never retried or solved in code: the user completes it in the WebView. */
export const challenge = (host: string, url: string) =>
  new AppError('challenge', 'The site wants a quick browser check.', { host, url });
export const aborted = () => new AppError('aborted', 'Cancelled.');

export const isAppError = (e: unknown): e is AppError => e instanceof AppError;
