// Takes the photographs of the site in site/studio.ts and puts them into site/pictures:
//
//   node site/pictures.mjs [names]
//
// They are committed. Run it after changing the look of the ground, the stones or the title, or a frame below.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'site/pictures');

/** A square is about to be closed; the twig above it was put there to stop another one. */
const OPENING = '...b. .ba.. .aab. .aa.. ..b..';
/** What happens on the ground while the page opens, in this order. */
const FALLING = [
  { name: 'first', stone: 16 },
  { name: 'second', stone: 6 },
  { name: 'third', stone: 17 },
  { name: 'thread', thread: 0, frames: 8 },
  { name: 'ring', ring: 13, kind: 'red' },
  { name: 'taken', stone: 13 },
];
const SQUARE = [[11, 12, 17, 16]];
const BESIDE = [[3.75, 1.15, 0.95, 0.75], [3.9, -1.35, 0.9, 0.7]];
/** The board as whoever sits in front of it sees it. */
const SEAT = { w: 1200, h: 900, from: [-0.36, 0.18, 10.9, -7, 56, 28], shade: [8, 0], heaps: [[3.75, 1.2, 0.85, 1], [-3.75, -1.1, 0.85, 1]] };
/** Other places: seen from beside the board, with the stones that wait, and upright, without them. */
const ELSEWHERE = '..... .ba.. .aab. .a... ..b..';
const WIDE = { w: 2400, h: 1350, cells: ELSEWHERE, hand: [8, 8], heaps: BESIDE };
const TALL = { w: 860, cells: ELSEWHERE, tall: true };

/** The courtyard, where the rules are explained: apricot stones and bits of tile on chalk. */
const YARD = { w: 1200, h: 900, scene: 'brick', pieces: 'pit', from: [-0.36, 0.02, 10.7, -7, 56, 28], heaps: SEAT.heaps };
const LESSON = {
  board: { cells: '..... ..... ..... ..... .....', from: [0.12, 0.12, 12.6, -7, 50, 30], hand: [13, 12], heaps: [[3.55, 0.6, 0.8, 1.5], [-3.7, -0.4, 0.8, 1.5]] },
  place: { cells: '..... .a.b. ..a.. .b... .....', hand: [10, 10], lifted: [[12, 0.5, 0.4]] },
  dead: { cells: '..b.. .aaB. .aa.. .b... .....', hand: [9, 9], ties: [[6, 7, 12, 11]], marks: [['cross', 8]] },
  double: { cells: '.b.b. .aaa. baaa. ..b.. ...b.', hand: [7, 7], ties: [[6, 7, 8, 11, 12, 13]], marks: [['red', 1], ['red', 17]] },
  loose: { cells: '...bb .a.bb ..b.. aaAb. aa..a', hand: [6, 6], ties: [[15, 16, 21, 20]], marks: [['red', 12], ['red', 18], ['cross', 17]] },
  press: { cells: 'ababa baab. baabb abaab aabab', marks: [['red', 17], ['red', 13]] },
  move: { cells: 'a.b.. .aa.b .a..b b..b. ..a.b', marks: [['ring', 22], ['dent', 17], ['dent', 12], ['dent', 23], ['dent', 21], ['dent', 20]] },
  open: { cells: '..b.. .aa.. .a..b ..ab. b....', marks: [['ring', 17], ['dent', 12]] },
  end: { cells: 'a..b. .aa.. .aa.. b...a ..b..', lost: [5, 9] },
  stuck: { cells: 'bba.. bba.. aa..a ..a.. .....' },
};

const HERO = {
  tall: { w: 860, h: 1860, tall: true, from: [0.02, 2.2, 19, -10, 42, 34], words: [-0.42, 4.6, 2.45, -10], shade: [7.4, 1.2] },
  middle: { w: 1240, h: 1660, tall: true, from: [0.05, 2.1, 15.6, -12, 40, 34], words: [-0.3, 4.75, 2.5, -12], shade: [7.4, 1.2] },
  wide: { w: 2560, h: 1340, hand: [8, 8], heaps: BESIDE, from: [2.95, 2.13, 13.3, -18, 36, 34], words: [0.35, 4.65, 2.75, -16], shade: [8, 0] },
};

/** Pictures with things in them that move on the page. */
const LAYERED = {
  'hero-tall': { frame: { ...HERO.tall, cells: OPENING, ties: SQUARE }, things: FALLING, widths: [860], quality: [0.5, 0.7] },
  'hero-middle': { frame: { ...HERO.middle, cells: OPENING, ties: SQUARE }, things: FALLING, widths: [1240], quality: [0.5, 0.7] },
  'hero-wide': { frame: { ...HERO.wide, cells: OPENING, ties: SQUARE }, things: FALLING, widths: [2560, 1600], quality: [0.5, 0.7] },
  try: {
    frame: { ...SEAT, cells: '..... .ba.. .aab. .aa.. ..b..', hand: [8, 8], ties: SQUARE },
    things: [
      { name: 'light', ring: 17, kind: 'land' },
      { name: 'stone', stone: 17 },
      { name: 'thread', thread: 0, frames: 8 },
      ...[6, 13, 22].flatMap((p) => [{ name: `ring-${p}`, ring: p, kind: 'red' }, { name: `twig-${p}`, stone: p }]),
    ],
    widths: [1200, 800],
    quality: [0.5, 0.7],
  },
};
const PLAIN = {
  place: { frame: { ...SEAT, cells: '..... .b... ..a.. .baa. .....', hand: [9, 10], lifted: [[18, 0.75, 0.4]] }, widths: [1200, 800] },
  exchange: { frame: { ...SEAT, cells: 'ababa babbb aaaab babbb abaaa', marks: [['red', 7], ['red', 16]] }, widths: [1200, 800] },
  move: { frame: { ...SEAT, cells: 'a.b.. .aa.b b.a.b ..b.. ba..b', marks: [['ring', 21], ['dent', 16], ['dent', 11], ['dent', 22], ['dent', 23]] }, widths: [1200, 800] },
  end: { frame: { ...SEAT, cells: '..a.. a..b. .aa.. .aab. b....', lost: [5, 9] }, widths: [1200, 800] },
  ...Object.fromEntries(Object.entries(LESSON).map(([name, frame]) => [`yard-${name}`, { frame: { ...YARD, ...frame }, widths: [1200, 800] }])),
  'lamp-wide': { frame: { ...WIDE, scene: 'lamp', from: [1.6, 0.6, 13.3, -18, 40, 34] }, widths: [2400, 1400] },
  'lamp-tall': { frame: { ...TALL, h: 1860, scene: 'lamp', from: [0.05, 0.9, 21, -10, 44, 34] }, widths: [860] },
  'snow-wide': { frame: { ...WIDE, scene: 'snow', pieces: 'date', from: [1.6, 0.6, 13.3, -18, 36, 34] }, widths: [2400, 1400] },
  'snow-tall': { frame: { ...TALL, h: 1100, scene: 'snow', pieces: 'date', from: [0, -0.4, 16.5, -12, 42, 34] }, widths: [860] },
  'brick-wide': { frame: { ...WIDE, scene: 'brick', pieces: 'pit', from: [1.6, 0.6, 13.3, -18, 36, 34] }, widths: [2400, 1400] },
  'brick-tall': { frame: { ...TALL, h: 1100, scene: 'brick', pieces: 'pit', from: [0, -0.4, 16.5, -12, 42, 34] }, widths: [860] },
  'slate-wide': { frame: { ...WIDE, scene: 'slate', pieces: 'yunzi', from: [1.6, 0.6, 13.3, -18, 36, 34] }, widths: [2400, 1400] },
  'slate-tall': { frame: { ...TALL, h: 1100, scene: 'slate', pieces: 'yunzi', from: [0, -0.4, 16.5, -12, 42, 34] }, widths: [860] },
};
/** For programs that show a link as a card, and want a JPEG. */
const CARDS = {
  preview: { w: 1200, h: 630, cells: OPENING, ties: SQUARE, hand: [8, 8], heaps: BESIDE, from: [1.5, 2.3, 12.6, -14, 36, 34], words: [0.9, 4.55, 2.9, -13], shade: [8, 0] },
  card: { w: 320, h: 320, cells: '..... .ba.. .aab. .aa.. ..b..', ties: SQUARE, from: [-0.45, 0.55, 7.2, -8, 58, 28], shade: [8, 0] },
};

const asked = process.argv.slice(2);
const wanted = (jobs) => Object.entries(jobs).filter(([name]) => !asked.length || asked.includes(name));
mkdirSync(out, { recursive: true });
const save = (name, data) => {
  const bytes = Buffer.from(data, 'base64');
  writeFileSync(join(out, name), bytes);
  console.log(name.padEnd(24), `${Math.round(bytes.length / 1024)} KB`);
};

const server = await createServer({ root, server: { port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.error(e));
await page.goto(`${server.resolvedUrls.local[0]}site/studio.html`);
await page.waitForFunction(() => window.studio);

const list = join(out, 'pictures.json');
/** What the pages have to know: sizes, and where the things that move belong. */
const known = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {};
for (const [name, { frame, things, widths, quality }] of wanted(LAYERED)) {
  const { grounds, sheet, size, places } = await page.evaluate(([f, t, w, q]) => studio.layers(f, t, w, q), [frame, things, widths, quality]);
  grounds.forEach((g, i) => save(`${name}-${widths[i]}.webp`, g));
  save(`${name}-things.webp`, sheet);
  known[name] = { size: [frame.w, frame.h], widths, sheet: size, places };
}
for (const [name, { frame, widths }] of wanted(PLAIN)) {
  const shots = await page.evaluate(([f, w]) => studio.shot(f, w, 'image/webp', 0.5), [frame, widths]);
  shots.forEach((g, i) => save(`${name}-${widths[i]}.webp`, g));
  known[name] = { size: [frame.w, frame.h], widths };
}
for (const [name, frame] of wanted(CARDS)) {
  const [shot] = await page.evaluate((f) => studio.shot(f, [f.w], 'image/jpeg', 0.8), frame);
  save(`${name}.jpg`, shot);
}
// The sheet that everything lies on: the middle of a white field of the game, which goes on without a seam.
if (!asked.length || asked.includes('paper')) {
  const paper = await page.evaluate(async () => {
    const img = new Image();
    img.src = '/src/assets/ui/bare.webp';
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 384;
    c.getContext('2d').drawImage(img, -48, -48);
    return c.toDataURL('image/webp', 0.7).split(',')[1];
  });
  save('paper.webp', paper);
}
writeFileSync(list, `${JSON.stringify(known, null, 1)}\n`);
await browser.close();
await server.close();
