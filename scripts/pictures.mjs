// The pictures in the README, and the upright one that a phone shows before it installs the game, taken from the app as it is:
//
//   node scripts/pictures.mjs [zh|en]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const docs = join(root, 'docs');
mkdirSync(docs, { recursive: true });

/** A close game of the engine against itself, and how far it has come when the pictures are taken: a square was just closed. */
const GAME = 'PORamzCTTWEh6wdlgOrkBRAl0JRdnA1Dn5wlwt4h35yUGCRasiNwOOOrsfUiQmDQbv4NBSpPbP3drSzGefCstlCMmXq6BvTXUPjEGNqm1atAjzJntqKXCvkKcc01LbCyEz38A';
const MOMENT = 97;

const server = await createServer({ root, server: { port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });

/** Opens the app at a size, with things already chosen. `prepare` runs in the page before the app looks at what is stored. */
async function open([width, height], lang, settings, hash) {
  const phone = width < 600;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.addInitScript(
    ([lang, settings]) => {
      localStorage.setItem('diufang.lang', lang);
      localStorage.setItem('diufang.1.settings', JSON.stringify({ quality: 'high', ...settings }));
    },
    [lang, settings],
  );
  await page.goto(`${base}#/${hash}`);
  await page.waitForFunction(() => window.df && document.querySelector('#stage[data-ready]'), null, { timeout: 90_000 });
  return page;
}

/** Waits until nothing moves and the finest picture is there. */
const calm = async (page, ms = 3500) => {
  await page.waitForTimeout(ms);
  return page.screenshot({ type: 'png' });
};

/** Lays out the game up to the moment before the square, then closes it, so that the thread is drawn. */
async function close(page) {
  await page.evaluate(
    async ([code, moment]) => {
      const [{ unpack }, { desk, startMatch }] = await Promise.all([import('/src/game/notation.ts'), import('/src/game/world.ts')]);
      const g = unpack(desk, code);
      startMatch(g.setup, { ...g, actions: g.actions.slice(0, moment - 1), left: [0, 0], hints: 0, undos: 0 });
      location.hash = '#/game';
      window.last = g.actions[moment - 1];
    },
    [GAME, MOMENT],
  );
  await page.waitForTimeout(2500);
  await page.evaluate(() => df.match.value.play(window.last));
}

/** Puts pictures side by side, in one row or in several, and writes them as one file. */
async function save(name, shots, { width, rows = 1, gap = 0, round = 0, quality = 0.86 }) {
  const page = await browser.newPage();
  const url = await page.evaluate(
    async ({ shots, width, rows, gap, round, quality }) => {
      const all = await Promise.all(
        shots.map(async (b) => {
          const i = new Image();
          i.src = `data:image/png;base64,${b}`;
          await i.decode();
          return i;
        }),
      );
      const row = all.length / rows;
      const each = (width - gap * (row - 1)) / row;
      const high = Math.round((each * all[0].height) / all[0].width);
      const c = document.createElement('canvas');
      c.width = width;
      c.height = high * rows + gap * (rows - 1);
      const g = c.getContext('2d', { alpha: round > 0 || gap > 0 });
      g.imageSmoothingQuality = 'high';
      all.forEach((i, n) => {
        const x = (n % row) * (each + gap);
        const y = Math.floor(n / row) * (high + gap);
        g.save();
        g.beginPath();
        g.roundRect(x, y, each, high, round);
        g.clip();
        g.drawImage(i, x, y, each, high);
        g.restore();
      });
      return c.toDataURL('image/webp', quality);
    },
    { shots: shots.map((b) => b.toString('base64')), width, rows, gap, round, quality },
  );
  const bytes = Buffer.from(url.split(',')[1], 'base64');
  writeFileSync(join(docs, name), bytes);
  console.log(name, `${Math.round(bytes.length / 1024)} KB`);
  await page.close();
}

const WIDE = [1440, 900];
const PHONE = [390, 844];
const langs = process.argv[2] ? [process.argv[2]] : ['zh', 'en'];

for (const lang of langs) {
  const home = await open(WIDE, lang, {}, '');
  await save(`home.${lang}.webp`, [await calm(home, 9000)], { width: 1600 });
  await close(home);
  await save(`game.${lang}.webp`, [await calm(home)], { width: 1600 });
  await home.close();

  const phones = [];
  const lesson = await open(PHONE, lang, { scene: 'slate', pieces: 'yunzi' }, 'learn/square');
  phones.push(await calm(lesson, 9000));
  await lesson.close();
  const night = await open(PHONE, lang, { scene: 'lamp' }, '');
  await close(night);
  phones.push(await calm(night));
  await night.close();
  const puzzle = await open(PHONE, lang, { scene: 'snow', pieces: 'date' }, 'puzzles');
  await puzzle.waitForTimeout(1500);
  await puzzle.click('.page:not([data-leaving]) footer .seal');
  phones.push(await calm(puzzle, 5000));
  await puzzle.close();
  const review = await open(PHONE, lang, { scene: 'brick', pieces: 'pit' }, `review/${GAME}`);
  // The whole game is gone over once.
  await review.waitForFunction(() => !document.querySelector('.way')?.disabled, null, { timeout: 120_000 });
  await review.waitForTimeout(20_000);
  await review.click('.way');
  phones.push(await calm(review, 6000));
  await review.close();
  await save(`phone.${lang}.webp`, phones, { width: 1600, gap: 28, round: 26 });

  if (lang !== 'zh') continue;
  const day = await open(PHONE, lang, {}, '');
  await close(day);
  await save('../public/phone.webp', [await calm(day)], { width: 780 });
  await day.close();
}

// The same moment in every place, with the interface out of the way.
const PAIRS = [
  ['loess', 'stone'],
  ['wheat', 'corn'],
  ['slate', 'yunzi'],
  ['brick', 'cap'],
  ['shore', 'coin'],
  ['rain', 'pit'],
  ['snow', 'date'],
  ['kang', 'jade'],
  ['lamp', 'reed'],
  ['lantern', 'date'],
];
const grounds = [];
for (const [scene, pieces] of PAIRS) {
  const page = await open([480, 760], 'zh', { scene, pieces }, '');
  await close(page);
  await page.addStyleTag({ content: '.ui { visibility: hidden; }' });
  await page.evaluate(() => df.stage.setView('game', { top: 24, right: 14, bottom: 24, left: 14 }, 0));
  grounds.push(await calm(page));
  await page.close();
}
await save('grounds.webp', grounds, { width: 1600, rows: 2 });

await browser.close();
await server.close();
