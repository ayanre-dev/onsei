export interface Chapter {
  title: string;
  /** seconds */
  start: number;
}

export interface Item {
  id: string;
  /** What the user pasted. */
  url: string;
  title: string;
  mediaUrl?: string;
  /** Voice actors (else the circle), shown under the title on the lock screen (D60). */
  artist?: string;
  /** Thumbnail from the site's page (shown through the censor setting). */
  thumb?: string;
  expiresAt?: number;
  chapters?: Chapter[];
  /** Track length in seconds, once the player has reported it (Library progress bar). */
  duration?: number;
  /** Chapters are cached against this; a different length means a different file. */
  totalLength?: number;
  gone?: boolean;
  addedAt: number;
}
