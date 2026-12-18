import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

// There is exactly one player in the app (D80): a second mini player once showed for a moment
// when going between screens (D75).
const root = join(__dirname, '../../..');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : [];
  });
const places = (tag: string) =>
  [...files(join(root, 'app')), ...files(join(root, 'src'))]
    .filter((p) => readFileSync(p, 'utf8').includes(tag))
    .map((p) => p.slice(root.length + 1).replace(/\\/g, '/'));

test('the player is mounted once, in the root layout, and nothing else draws a mini player', () => {
  expect(places('<PlayerPanel')).toEqual(['app/_layout.tsx']);
  expect(places('<MiniPlayer')).toEqual(['src/components/PlayerPanel.tsx']);
});
