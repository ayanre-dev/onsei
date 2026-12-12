// The "Based on your taste" list (D64), worked out on the phone from the taste, library and
// favourites stores. No request. Recomputed only when one of them changes.

import { useMemo, useState } from 'react';
import { useStore } from '../store/createStore';
import { favourites } from '../store/favourites';
import { library } from '../store/library';
import { taste } from '../store/taste';
import { type TastePick, tastePicks, workKey } from '../store/tasteMath';

export const TASTE_ID = 'taste';

export function useTastePicks(): TastePick[] {
  const works = useStore(taste, (s) => s.works);
  const seen = useStore(taste, (s) => s.seen);
  const items = useStore(library, (s) => s.items);
  const playlists = useStore(library, (s) => s.playlists);
  const favList = useStore(favourites, (s) => s.list);
  // Time is read once per screen visit: points fade over months, so that's plenty.
  const [now] = useState(() => Date.now());
  return useMemo(() => {
    try {
      const inAny = new Set(playlists.flatMap((p) => p.itemIds));
      const savedKeys = new Set(items.filter((i) => inAny.has(i.id)).map((i) => workKey(i.url)));
      const of = (kind: string) => new Set(favList.filter((f) => f.kind === kind).map((f) => f.key));
      return tastePicks({ works, seen }, savedKeys, { tags: of('tag'), cvs: of('cv'), circles: of('circle') }, now);
    } catch (e) {
      console.warn('taste picks', e);
      return [];
    }
  }, [works, seen, items, playlists, favList, now]);
}
