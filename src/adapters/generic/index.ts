import type { SiteAdapter } from '../types';

/** Direct audio links. resolve() makes no request at all; the probe does the checking. */
const generic: SiteAdapter = {
  id: 'generic',
  matches: (url) => /^https?:\/\//i.test(url),
  policy: {},
  async resolve(url) {
    const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'Audio');
    return { title: name.replace(/\.(mp3|m4a|aac)$/i, ''), mediaUrl: url };
  },
};

export default generic;
