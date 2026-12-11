import type { Item } from '../../types';
import {
  LATER_ID,
  RECENT_MAX,
  cleanName,
  coverOf,
  createPlaylist,
  deletePlaylist,
  itemsOf,
  migratePlaylists,
  playlistsOf,
  pushRecent,
  renamePlaylist,
  setInPlaylist,
} from '../playlists';

const item = (id: string, thumb?: string): Item => ({ id, url: `https://japaneseasmr.com/${id}/`, title: id, addedAt: 0, ...(thumb ? { thumb } : {}) });

describe('playlists', () => {
  it('turns the old single Library list into Listen later, same order', () => {
    const items = [item('c'), item('b'), item('a')];
    const list = migratePlaylists(items, undefined, false);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: LATER_ID, system: 'later', itemIds: ['c', 'b', 'a'] });
  });

  it('after migrating, keeps playlists as they are and Listen later first', () => {
    const own = { id: 'p1', name: 'Mine', itemIds: ['a'], createdAt: 1 };
    const laterList = { id: LATER_ID, name: '', system: 'later' as const, itemIds: ['b'], createdAt: 0 };
    expect(migratePlaylists([item('a'), item('b')], [own, laterList], true)).toEqual([laterList, own]);
    // Listen later missing (e.g. damaged storage): put back, empty.
    expect(migratePlaylists([], [own], true)[0]).toMatchObject({ id: LATER_ID, itemIds: [] });
    // Garbage in storage.
    expect(migratePlaylists([], [null, { id: 'p', name: 3, itemIds: 'x' }, { id: 'q', name: 'Q', itemIds: ['a', 'a', 7] }] as never, true).slice(1)).toEqual([
      { id: 'p', name: '', itemIds: [], createdAt: 0 },
      { id: 'q', name: 'Q', itemIds: ['a'], createdAt: 0 },
    ]);
    expect(migratePlaylists([], 'x' as never, true)).toHaveLength(1);
  });

  it('a work can be in several playlists, newest added first, no duplicates', () => {
    let list = migratePlaylists([], undefined, false);
    list = createPlaylist(list, 'Mine', 'p1', 1);
    list = setInPlaylist(list, LATER_ID, 'a', true);
    list = setInPlaylist(list, LATER_ID, 'b', true);
    list = setInPlaylist(list, 'p1', 'a', true);
    list = setInPlaylist(list, LATER_ID, 'a', true); // again: moves to the front, once
    expect(list[0].itemIds).toEqual(['a', 'b']);
    expect(playlistsOf(list, 'a')).toEqual(new Set([LATER_ID, 'p1']));
    list = setInPlaylist(list, LATER_ID, 'a', false);
    expect(playlistsOf(list, 'a')).toEqual(new Set(['p1']));
    expect(list[0].itemIds).toEqual(['b']);
  });

  it('names: trimmed, single spaces, max 60, empty refused', () => {
    expect(cleanName('  my   list ')).toBe('my list');
    expect(cleanName('   ')).toBeNull();
    expect(cleanName('x'.repeat(80))).toHaveLength(60);
    const list = migratePlaylists([], undefined, false);
    expect(createPlaylist(list, '  ', 'p', 1)).toBe(list);
  });

  it('Listen later cannot be renamed or deleted; own playlists can', () => {
    let list = createPlaylist(migratePlaylists([], undefined, false), 'Mine', 'p1', 1);
    list = renamePlaylist(list, LATER_ID, 'Hacked');
    list = renamePlaylist(list, 'p1', 'Renamed');
    expect(list.map((p) => p.name)).toEqual(['', 'Renamed']);
    list = deletePlaylist(list, LATER_ID);
    list = deletePlaylist(list, 'p1');
    expect(list.map((p) => p.id)).toEqual([LATER_ID]);
  });

  it('history keeps the last 50, newest first, each once', () => {
    let recent: string[] = [];
    for (let i = 0; i < 60; i++) recent = pushRecent(recent, `i${i}`);
    expect(recent).toHaveLength(RECENT_MAX);
    expect(recent[0]).toBe('i59');
    recent = pushRecent(recent, 'i40');
    expect(recent[0]).toBe('i40');
    expect(recent.filter((r) => r === 'i40')).toHaveLength(1);
  });

  it('cover is the most recently added item that has a thumbnail', () => {
    const items = [item('a', 'https://img/a.jpg'), item('b'), item('c', 'https://img/c.jpg')];
    expect(coverOf(['b', 'c', 'a'], items)?.id).toBe('c');
    expect(coverOf(['b'], items)).toBeUndefined();
    expect(coverOf([], items)).toBeUndefined();
  });

  it('lists items in playlist order and skips missing ones', () => {
    expect(itemsOf(['b', 'gone', 'a'], [item('a'), item('b')]).map((i) => i.id)).toEqual(['b', 'a']);
  });
});
