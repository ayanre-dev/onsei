import { drag, settle } from '../panelMath';

const travel = { player: 700, tracks: 600 };
const mini = { player: 0, tracks: 0 };
const full = { player: 1, tracks: 0 };
const tracks = { player: 1, tracks: 1 };

describe('letting go', () => {
  test('a flick decides by itself, however short', () => {
    expect(settle(true, 0.98, 900)).toBe(0);
    expect(settle(false, 0.02, -900)).toBe(1);
    expect(settle(false, 0.9, 900)).toBe(0);
  });
  test('slowly: a fifth of the way is enough, less springs back', () => {
    expect(settle(true, 0.95, 50)).toBe(1);
    expect(settle(true, 0.75, 50)).toBe(0);
    expect(settle(false, 0.1, -50)).toBe(0);
    expect(settle(false, 0.3, -50)).toBe(1);
  });
});

describe('dragging moves one thing at a time', () => {
  test('mini player: up opens it, down does nothing, never the tracks', () => {
    expect(drag(mini, -350, travel, true)).toEqual({ player: 0.5, tracks: 0 });
    expect(drag(mini, 200, travel, true)).toEqual(mini);
    expect(drag(mini, -5000, travel, true)).toEqual(full);
  });
  test('full player: down closes it, up brings the tracks if there are any', () => {
    expect(drag(full, 350, travel, true)).toEqual({ player: 0.5, tracks: 0 });
    expect(drag(full, -300, travel, true)).toEqual({ player: 1, tracks: 0.5 });
    expect(drag(full, -300, travel, false)).toEqual(full);
  });
  test('tracks open: down closes the tracks and never the player', () => {
    expect(drag(tracks, 300, travel, true)).toEqual({ player: 1, tracks: 0.5 });
    expect(drag(tracks, 5000, travel, true)).toEqual(full);
    expect(drag(tracks, -200, travel, true)).toEqual(tracks);
  });
});
