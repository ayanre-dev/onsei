import type { SiteAdapter } from '../types';

/** Direct audio links (MP3 file or HLS .m3u8 playlist). resolve() makes no request at all; the probe does the checking. */
const generic: SiteAdapter = {
  id: 'generic',
  matches: (url) => /^https?:\/\//i.test(url),
  policy: {},
  async resolve(url) {
    let name = new URL(url).pathname.split('/').pop() || 'Audio';
    try {
      name = decodeURIComponent(name);
    } catch {
      // A server can accept a literal percent sign in a filename.
    }
    return { title: name.replace(/\.(mp3|m4a|aac|m3u8)$/i, ''), mediaUrl: url };
  },
};

export default generic;
