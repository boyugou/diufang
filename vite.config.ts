import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { early, earlyWords } from './scripts/early';
import { manifests } from './scripts/manifests';
import { single } from './scripts/single.mjs';
import { tongues } from './scripts/tongues.mjs';
import { web } from './scripts/web.mjs';

const { homepage } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8'));
/** Where the game is published, if it is: links that leave a file or the app lead there. */
const site: string = homepage ? homepage.replace(/\/*$/, '/') : '';

export default defineConfig(({ mode }) => ({
  // Relative, so that the game runs in any folder of any server.
  base: './',
  define: { __HOMEPAGE__: JSON.stringify(site) },
  plugins: [earlyWords(site, mode === 'single'), tongues(), mode === 'single' ? single() : web(site, () => ({ ...early(), ...manifests() }))],
  // Chromium 86 is what older versions of the 360 browser are built on. scripts/budget.mjs minds the size.
  build: {
    target: ['chrome86', 'firefox101', 'safari15'],
    chunkSizeWarningLimit: Infinity,
    // Small pictures travel in the program, but those of other pieces than the first can wait until somebody wants to see
    // them, and the letters of two names until somebody opens the list of languages.
    assetsInlineLimit: (file) => (/\/pieces\/(?!stone)\w+\.webp$|\/names\.\w+\.woff2$/.test(file) ? false : undefined),
  },
  worker: { format: 'iife' },
  // The limit is there for a test that hangs, not for a machine that is slow.
  test: { include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], testTimeout: 120_000 },
}));
