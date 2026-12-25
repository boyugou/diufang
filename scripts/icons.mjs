// Makes everything the game is recognised by before it is open: app icons, favicon, link preview,
// the layers of the icons of the apps, the title and the shade of the loading screen, what an iPhone shows before
// that, and the window a Mac app comes in. Run it after changing the look of the ground, the pebbles or the title:
//
//   npm run icons
//
// The large ones are photographs of the real scene, taken in dev/studio.ts. After it,
// node android/icon/pack.mjs brings the layers into the Android app.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const save = (path, data, encoding = 'base64') => {
  const bytes = Buffer.from(data, encoding);
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), bytes);
  console.log(`${path}  ${(bytes.length / 1024).toFixed(1)} KB`);
};

const server = await createServer({ root, server: { port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 1100 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.error(e));
await page.goto(server.resolvedUrls.local[0] + 'dev/studio.html');
await page.waitForFunction(() => window.studio);

// ---- photographs ----

// Phones may cut a masked icon down to the circle in the middle that is 80 % wide.
const [i512, i192, i180, masked] = await page.evaluate(() =>
  studio.icon([
    { distance: 10, sizes: [[512, 'image/webp'], [192, 'image/png'], [180, 'image/png']] },
    { distance: 13.4, sizes: [[512, 'image/webp']] },
  ]),
);
save('public/icons/icon-512.webp', i512);
save('public/icons/icon-192.png', i192);
save('public/icons/icon-180.png', i180);
save('public/icons/masked-512.webp', masked);
save('public/preview.jpg', await page.evaluate(() => studio.preview(1200, 630)));
const title = await page.evaluate(() => studio.title(640, 340));
save('src/assets/title.webp', title);
save('src/assets/shade.webp', await page.evaluate(() => studio.shade(160, 100)));
// Android shows the middle 72 of 108 parts, and whatever is in the middle 66 is safe from any mask.
const [fore, back] = await page.evaluate(() => studio.layers(1024, 17.5));
save('android/icon/fore.png', fore);
save('android/icon/back.png', back);
// Apple's icon shows all of its layers. Its systems round the corners.
const [upper, lower] = await page.evaluate(() => studio.layers(1024, 11.7, true));
save('apple/App/AppIcon.icon/Assets/stones.png', upper);
save('apple/App/Assets.xcassets/SpatialIcon.solidimagestack/Stones.solidimagestacklayer/Content.imageset/stones.png', upper);
save('apple/App/AppIcon.icon/Assets/ground.png', lower);
save('apple/App/Assets.xcassets/SpatialIcon.solidimagestack/Earth.solidimagestacklayer/Content.imageset/ground.png', lower);

// ---- the same picture, flat: a black rubbing, white stones, magenta thread ----

const [INK, WHITE, RED] = ['#15120f', '#f5f1e9', '#e01a68'];
/** A pebble around x, y with half axes a, b, turned and a little lopsided. */
const pebble = ([x, y, a, b, turn]) =>
  `<path transform="translate(${x} ${y}) rotate(${turn})" d="M${-a} 0C${-a} ${-b * 0.5} ${-a * 0.5} ${-b} 0 ${-b}S${a} ${-b * 0.62} ${a} 0 ${a * 0.62} ${b} 0 ${b} ${-a} ${b * 0.6} ${-a} 0Z"/>`;
const STONES = [[10, 10.2, 4.7, 3.9, -14], [22.1, 9.9, 4.6, 4, 62], [10, 21.9, 4.5, 4.1, 28], [21.9, 22.1, 4.7, 3.9, 112]].map(pebble);
const svg = (content, box = '0 0 32 32') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${content}</svg>`;
// Every edge lies on a whole pixel at 16 px.
const LINES = `<path d="M10-9v50M22-9v50M-9 10h50M-9 22h50" stroke="${WHITE}" stroke-width="2" opacity=".38"/>`;
const THREAD = `<rect x="4" y="4" width="24" height="24" rx="6.5" fill="none" stroke="${RED}" stroke-width="4"/>`;
const stones = (n) => `<g fill="${WHITE}">${STONES.slice(0, n).join('')}</g>`;
const mark = svg(`<clipPath id="a"><rect width="32" height="32" rx="6"/></clipPath><g clip-path="url(#a)"><path d="M0 0h32v32H0z" fill="${INK}"/>${LINES}</g>${THREAD}${stones(4)}`);
// For the menu of the app icon, which phones cut to a circle.
const round = (content) => svg(`<path d="M-9-9h50v50H-9z" fill="${INK}"/>${LINES}${content}`, '-7 -7 46 46');
const fresh = round(THREAD + stones(4));
// The puzzle of the day: the fourth stone is still to be found.
const puzzle = round(`${stones(3)}<circle cx="22" cy="22" r="3.8" fill="${INK}" stroke="${RED}" stroke-width="2.6"/>`);
// In one colour only a gap can tell the thread from the stones.
const mono = svg(
  `<rect x="3.6" y="3.6" width="24.8" height="24.8" rx="7.6" fill="none" stroke="#fff" stroke-width="2.6"/><g fill="#fff" transform="translate(1.6 1.6) scale(.9)">${STONES.join('')}</g>`,
  '-10.12 -10.12 52.24 52.24',
);
save('public/icons/favicon.svg', mark, 'utf8');
const draw = (picture, size) =>
  page.evaluate(
    async ([picture, size]) => {
      const image = new Image();
      image.src = 'data:image/svg+xml,' + encodeURIComponent(picture.replace('<svg', `<svg width="${size}" height="${size}"`));
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL().split(',')[1];
    },
    [picture, size],
  );
save('public/icons/favicon-32.png', await draw(mark, 32));
save('public/icons/new-96.png', await draw(fresh, 96));
save('public/icons/puzzle-96.png', await draw(puzzle, 96));
save('android/icon/mono.png', await draw(mono, 1024));

// ---- before an iPhone app runs ----

// The loading screen of the page as #cover in index.html draws it, with the title a little above the middle.
// apple/App/Launch.storyboard lays it on the same ground.
const launch = await page.evaluate(async (title) => {
  const image = Object.assign(new Image(), { src: 'data:image/webp;base64,' + title });
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 367 });
  const c = canvas.getContext('2d');
  c.fillStyle = '#cdae84';
  c.fillRect(0, 0, 640, 367);
  c.globalCompositeOperation = 'hard-light';
  c.drawImage(image, 0, 0);
  return canvas.toDataURL().split(',')[1];
}, title);
save('apple/App/Assets.xcassets/Launch.imageset/launch.png', launch);

// ---- the window a Mac app comes in ----

await page.evaluate(() => studio.disk(640, 440));
save('apple/disk.jpg', await page.screenshot({ clip: { x: 0, y: 0, width: 640, height: 440 }, type: 'jpeg', quality: 88 }));

await browser.close();
await server.close();
