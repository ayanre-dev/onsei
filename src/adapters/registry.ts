import generic from './generic';
import type { SiteAdapter } from './types';

// Site adapters go above `generic`. None chosen yet (CLAUDE.md rule 9, M5).
export const adapters: SiteAdapter[] = [generic];

export const adapterFor = (url: string): SiteAdapter => adapters.find((a) => a.matches(url)) ?? generic;
