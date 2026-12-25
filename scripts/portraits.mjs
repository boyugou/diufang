// Photographs the playing pieces for the interface. Run after changing src/scene/pieces, for all of them or only some:
//
//   node scripts/portraits.mjs [set …]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'src/assets/pieces');
mkdirSync(out, { recursive: true });
const server = await createServer({ root, server: { port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
await page.goto(server.resolvedUrls.local[0] + 'dev/stage.html');
await page.waitForFunction(() => window.stage, null, { timeout: 60_000 });
const some = process.argv.slice(2);
for (const id of some.length ? some : ['stone', 'pit', 'reed', 'corn', 'date', 'cap', 'coin', 'yunzi', 'jade'])
  for (const side of [0, 1]) {
    const url = await page.evaluate(([id, side]) => window.stage.portrait(id, side, 160), [id, side]);
    const bytes = Buffer.from(url.split(',')[1], 'base64');
    writeFileSync(join(out, `${id}${side}.webp`), bytes);
    console.log(`${id}${side}  ${(bytes.length / 1024).toFixed(1)} KB`);
  }
await browser.close();
await server.close();
