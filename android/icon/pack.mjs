// Turns the three layers of the icon (fore, back and mono.png, 1024 px) into what the Android app contains.
// Run it when the icon has changed:
//
//   node android/icon/pack.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const [fore, back, mono] = ['fore', 'back', 'mono'].map((n) => `data:image/png;base64,${readFileSync(join(here, n + '.png'), 'base64')}`);

// A launcher layer is 108 dp wide, of which the middle 72 are seen. The start screen shows the front layer at 288 dp.
const icons = [
  { file: 'mipmap-xxxhdpi/icon_fore', size: 432, layers: [fore] },
  { file: 'mipmap-xxxhdpi/icon_back', size: 432, layers: [back] },
  { file: 'mipmap-xxxhdpi/icon_mono', size: 432, layers: [mono] },
  { file: 'drawable-nodpi/splash', size: 864, layers: [fore] },
  // Android 7 knows nothing of layers.
  { file: 'mipmap-xxxhdpi/icon', size: 192, layers: [back, fore], round: 176 },
];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
for (const { file, ...icon } of icons) {
  const url = await page.evaluate(async ({ size, layers, round }) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    if (round) {
      c.arc(size / 2, size / 2, round / 2, 0, 7);
      c.clip();
    }
    for (const src of layers) {
      const image = Object.assign(new Image(), { src });
      await image.decode();
      const w = round ? (round * 108) / 72 : size;
      c.drawImage(image, (size - w) / 2, (size - w) / 2, w, w);
    }
    return canvas.toDataURL('image/webp', 0.9);
  }, icon);
  const out = join(here, '../res', file + '.webp');
  mkdirSync(dirname(out), { recursive: true });
  const bytes = Buffer.from(url.split(',')[1], 'base64');
  writeFileSync(out, bytes);
  console.log(`${file}.webp  ${(bytes.length / 1024).toFixed(1)} KB`);
}
await browser.close();
