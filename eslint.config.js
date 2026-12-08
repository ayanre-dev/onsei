// The network-boundary rules from CLAUDE.md §M2.1 live here. They are errors, not warnings.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

const noNetworkGlobals = [
  'error',
  { name: 'fetch', message: 'Only src/net/client.ts may call fetch. Use the NetClient.' },
  { name: 'XMLHttpRequest', message: 'Only src/net/client.ts may make HTTP requests.' },
  { name: 'WebSocket', message: 'No sockets: the app is a single-listener player.' },
  { name: 'EventSource', message: 'No background connections.' },
];

const httpLibs = ['axios', 'ky', 'node-fetch', 'cross-fetch', 'superagent', 'got'].map((name) => ({
  name,
  message: 'All HTTP goes through src/net/client.ts.',
}));

const queueCalls = ['add', 'load', 'setQueue', 'reset', 'seekTo', 'skip', 'retry'].map((m) => ({
  selector: `CallExpression[callee.object.name='TrackPlayer'][callee.property.name='${m}']`,
  message: `TrackPlayer.${m} is only allowed in src/player/loadItem.ts / seek.ts (one stream, guarded seeks).`,
}));

module.exports = defineConfig([
  expoConfig,
  { ignores: ['node_modules/**', 'ios/**', 'android/**', '.expo/**', 'scripts/**', 'jest.setup.js'] },
  {
    rules: {
      'no-restricted-globals': noNetworkGlobals,
      'no-restricted-imports': ['error', { paths: httpLibs }],
      'no-restricted-syntax': ['error', ...queueCalls],
    },
  },
  {
    files: ['src/net/client.ts'],
    rules: { 'no-restricted-globals': 'off' },
  },
  {
    files: ['src/player/loadItem.ts', 'src/player/seek.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    // Screens never call adapters directly.
    files: ['app/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: httpLibs, patterns: [{ group: ['**/adapters/*', '**/adapters/**'], message: 'Screens go through the store / player, not adapters.' }] },
      ],
    },
  },
  {
    // Pure modules: no React, no RNTP.
    files: ['src/chapters/**', 'src/net/**'],
    ignores: ['src/net/index.ts', 'src/net/headers.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [...httpLibs, 'react', 'react-native', 'react-native-track-player'] },
      ],
    },
  },
  {
    files: ['**/__tests__/**'],
    languageOptions: { globals: { jest: 'readonly', describe: 'readonly', it: 'readonly', expect: 'readonly', beforeEach: 'readonly', afterEach: 'readonly' } },
  },
]);
