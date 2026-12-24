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

/** Each way of playing on a ground of its own, showing what sets it apart: a line, a claw, a stone in the palace. */
const NEAR = {
  5: { from: [-0.3, 0.05, 11, -7, 56, 28], heaps: SEAT.heaps },
  6: { from: [-0.4, 0.08, 13.2, -7, 56, 28], heaps: [[4.4, 1.4, 0.9, 1.1], [-4.4, -1.2, 0.9, 1.1]] },
  7: { from: [-0.5, 0.1, 15.6, -7, 56, 28], heaps: [[5.1, 1.6, 1, 1.3], [-5.1, -1.4, 1, 1.3]] },
  8: { from: [-0.3, 0.12, 17, -7, 56, 28], heaps: [[5.2, 1.8, 1, 1.4], [-5.2, -1.6, 1, 1.4]] },
  15: { from: [-0.05, 0.16, 18.4, -5, 57, 28], heaps: [[5.25, 1.5, 0.9, 2], [-5.3, -1.3, 0.9, 2]] },
};
const reds = (...points) => points.map((p) => ['red', p]);
const SETS = {
  qifang: { cells: '..b.... .a..b.. ...b..a aaaaaaa b....b. ..a.b.. .b...a.', hand: [0, 9], ties: [[21, 22, 23, 24, 25, 26, 27]], marks: reds(11, 17, 33), shade: [9, 0] },
  wufang: { scene: 'brick', pieces: 'pit', cells: '.b... .aab. .aa.. b..b. ..a..', hand: [0, 8], ties: [[6, 7, 12, 11]], marks: reds(8) },
  shiwufang: {
    scene: 'snow',
    pieces: 'date',
    cells:
      '...Ab....bbbb.. .baaa..babbbba. .aaAbb.aaabAbbb .aAbAababa.aaba ..ab.abbaa..b.. ..a.abbbab..bb. .bbabbAbb...... .aaaa.bba...... ' +
      '.baabbab....... aaabbaaaAa..... aabbb.baa.b.... .aba.a.aaba.... ............... ............... ...............',
    hand: [58, 58],
    ties: [[135, 136, 151, 150]],
    marks: reds(152),
    shade: [9, 0],
  },
  qiafang: { pieces: 'date', palace: true, cells: 'b...b.. ..a..b. b.a..a. .b..ab. ..baa.. a....b. ..b...a', hand: [0, 7], marks: [['ring', 16], ['dent', 24], ['dent', 15], ['dent', 17], ['dent', 23]], shade: [9, 0] },
  ningxia: { scene: 'slate', pieces: 'yunzi', cells: 'ab.b.a. .aab.b. .aa.b.a b...bb. .ab.bba a...ab. .b.a... b..a..b', hand: [0, 8], ties: [[8, 9, 16, 15], [25, 26, 33, 32]] },
  xinjiang: { pieces: 'date', cells: 'aaaaaaa b..b... ..b..a. .a...b. b..a..b ..b..a. a...b..', hand: [0, 8], ties: [[0, 1, 2, 3, 4, 5, 6]], marks: reds(10, 16), shade: [9, 0] },
  yanan: { scene: 'lamp', cells: 'b...b. .a..a. bbbbbb a...a. ..a..b .b.a..', hand: [0, 5], ties: [[12, 13, 14, 15, 16, 17]], marks: reds(7, 10) },
  liuzhou: { scene: 'brick', cells: '..ab.. b.a..b .aab.. ..a.b. b.a..a .ba...', hand: [0, 5], ties: [[2, 8, 14, 20, 26, 32]], marks: reds(3, 22) },
  wuhu: { cells: 'a..b. .a..b b.a.. ..ba. .b..a', hand: [0, 6], ties: [[0, 6, 12, 18, 24]], marks: reds(3, 9, 10, 17, 21), shade: [8, 0] },
  dabian: { scene: 'snow', pieces: 'date', cells: 'b..b. .a.a. b.a.b .a.a. ..b..', hand: [0, 6], ties: [[6, 8, 12, 16, 18]], marks: reds(3, 10, 22) },
  weifang: { scene: 'slate', pieces: 'yunzi', cells: '....... .b..a.. ...aa.b ..abba. .b.aba. ....a.. .a...b.', hand: [0, 9], marks: reds(24, 25, 32) },
};

/** A game that was left where it stood when the sun went down. */
const EVENING = {
  cells: '..a..b. .aa.... ..a..b. b...... .a..a.. ....... b..a...',
  mood: { sun: [-0.92, 0.17, -0.34], sunlight: '#ff9d5c', power: 6.4, above: '#7f92d0', below: '#7d5c4a', ambient: 1.2, exposure: 2.05 },
  shade: [10, 2],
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
  ...Object.fromEntries(Object.entries(SETS).map(([id, frame]) => [`set-${id}`, { frame: { w: 1200, h: 900, ...NEAR[frame.cells.split(' ').length], ...frame }, widths: [1200, 800] }])),
  'lamp-wide': { frame: { ...WIDE, scene: 'lamp', from: [1.6, 0.6, 13.3, -18, 40, 34] }, widths: [2400, 1400] },
  'lamp-tall': { frame: { ...TALL, h: 1860, scene: 'lamp', from: [0.05, 0.9, 21, -10, 44, 34] }, widths: [860] },
  'evening-wide': { frame: { ...EVENING, w: 2400, h: 1200, hand: [7, 9], heaps: [[4.9, 1.4, 1.05, 0.9], [5.2, -1.6, 1, 0.9]], from: [2.5, 0.3, 15.8, -16, 33, 34] }, widths: [2400, 1400] },
  'evening-tall': { frame: { ...EVENING, w: 860, h: 1700, tall: true, from: [0, 2.7, 25, -12, 42, 36] }, widths: [860] },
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
