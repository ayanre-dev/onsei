import generic from './generic';
import japaneseasmr from './japaneseasmr';
import type { SiteAdapter } from './types';

// Site adapters go above `generic` so they claim their own pages first.
export const adapters: SiteAdapter[] = [japaneseasmr, generic];

export const adapterFor = (url: string): SiteAdapter => adapters.find((a) => a.matches(url)) ?? generic;
