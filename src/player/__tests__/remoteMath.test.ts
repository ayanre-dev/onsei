import { remoteAction } from '../remoteMath';

const base = { state: 'paused', playWhenReady: false, hasItem: true, loading: false };

describe('remoteAction (headphone / lock-screen play-pause)', () => {
  it('resumes a paused track on Play', () => {
    expect(remoteAction('play', base)).toBe('play');
  });

  it('treats a Pause while nothing plays as a toggle meant to resume', () => {
    // The library sends Pause for a toggle whenever its state isn't exactly "paused".
    for (const state of ['paused', 'ready']) {
      expect(remoteAction('pause', { ...base, state })).toBe('play');
      expect(remoteAction('pause', { ...base, state, playWhenReady: true })).toBe('play');
    }
    expect(remoteAction('pause', { ...base, state: 'buffering', playWhenReady: false })).toBe('play');
  });

  it('pauses when something is playing or about to', () => {
    expect(remoteAction('pause', { ...base, state: 'playing', playWhenReady: true })).toBe('pause');
    expect(remoteAction('pause', { ...base, state: 'buffering', playWhenReady: true })).toBe('pause');
    expect(remoteAction('pause', { ...base, state: 'loading', playWhenReady: true })).toBe('pause');
  });

  it('restarts a finished track instead of doing nothing', () => {
    expect(remoteAction('play', { ...base, state: 'ended' })).toBe('restart');
    expect(remoteAction('pause', { ...base, state: 'ended', playWhenReady: true })).toBe('restart');
  });

  it('reloads only when nothing is loaded or the player failed', () => {
    for (const state of ['none', 'stopped', 'error']) {
      expect(remoteAction('play', { ...base, state })).toBe('reload');
      expect(remoteAction('pause', { ...base, state })).toBe('reload');
    }
  });

  it('never acts without an item or while the app is already loading one', () => {
    expect(remoteAction('play', { ...base, hasItem: false })).toBe('none');
    expect(remoteAction('play', { ...base, state: 'none', loading: true })).toBe('none');
    expect(remoteAction('pause', { ...base, state: 'error', loading: true })).toBe('none');
  });
});
