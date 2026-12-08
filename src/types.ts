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
  expiresAt?: number;
  chapters?: Chapter[];
  /** Chapters are cached against this; a different length means a different file. */
  totalLength?: number;
  gone?: boolean;
  addedAt: number;
}
