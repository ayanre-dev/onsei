import { inspectPlaylist, isHlsUrl } from '../hls';

describe('isHlsUrl', () => {
  it('matches .m3u8 paths, ignoring query and case', () => {
    expect(isHlsUrl('https://v.example/RJ01.m3u8')).toBe(true);
    expect(isHlsUrl('https://v.example/RJ01.M3U8?token=x#t')).toBe(true);
    expect(isHlsUrl('https://v.example/a.mp3')).toBe(false);
    expect(isHlsUrl('https://v.example/a.mp3?f=x.m3u8')).toBe(false);
    expect(isHlsUrl('not a url')).toBe(false);
  });
});

describe('inspectPlaylist', () => {
  it('sums #EXTINF for a finished media playlist', () => {
    const text = String.fromCharCode(0xfeff) + '#EXTM3U\r\n#EXTINF:9.98,\r\na.ts\r\n#EXTINF:10.02,\r\nb.ts\r\n#EXT-X-ENDLIST\r\n';
    expect(inspectPlaylist(text)).toEqual({ master: false, durationSec: 20 });
  });

  it('no duration while the playlist is not finished', () => {
    expect(inspectPlaylist('#EXTM3U\n#EXTINF:10,\na.ts\n')).toEqual({ master: false });
  });

  it('recognises a master playlist and does not look inside variants', () => {
    const text = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=128000\naudio/index.m3u8\n';
    expect(inspectPlaylist(text)).toEqual({ master: true });
  });

  it('rejects anything that is not a playlist', () => {
    expect(inspectPlaylist('<!DOCTYPE html><html>')).toBeNull();
    expect(inspectPlaylist('')).toBeNull();
  });
});
