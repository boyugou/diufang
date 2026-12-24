// Makes the sheets to print from site/sheet.tsx, in every language, as a PDF and as a picture that one can send around:
//
//   node site/boards.mjs
//
// They are committed. Run it after changing the sheet; a test tells if they are older than its text.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { load } from './load.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const { assets, mark, sheets } = await load('/site/make.tsx');
const { files, names } = await assets();
const types = { '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.html': 'text/html; charset=utf-8' };
/** Twice what a screen has: enough for a printer in a shop. */
const [WIDTH, HEIGHT, SCALE] = [794, 1123, 2];

/** A picture in sixteen greys: far smaller than one in colours, and any old phone can keep it. */
function png(width, height, rows) {
  const lines = Buffer.alloc((width / 2 + 1) * height);
  for (let y = 0; y < height; y++) rows.copy(lines, y * (width / 2 + 1) + 1, (y * width) / 2, ((y + 1) * width) / 2);
  const chunk = (kind, data) => {
    const body = Buffer.concat([Buffer.from(kind), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head[8] = 4;
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(lines, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: SCALE });
const marks = {};
mkdirSync('site/boards', { recursive: true });
for (const [name, { html }] of sheets(names)) {
  await page.unroute('**/*');
  await page.route('**/*', (r) => {
    const at = new URL(r.request().url()).pathname.slice(1);
    const body = at === 'board.html' ? html : files.get(at);
    return body ? r.fulfill({ body, contentType: types[extname(at)] }) : r.abort();
  });
  await page.goto('http://site.test/board.html');
  await page.evaluate(() => document.fonts.ready);
  const [beside, rules, foot] = await page.evaluate(() => ['.beside figure:last-child', '.rules', 'footer'].map((s) => document.querySelector(s).getBoundingClientRect()).map((b) => [b.top, b.bottom]));
  if (beside[1] > rules[0]) throw new Error(`${name}: what stands beside the board is ${Math.ceil(beside[1] - rules[0])} pixels too long`);
  if (rules[1] > foot[0]) throw new Error(`${name}: the rules are ${Math.ceil(rules[1] - foot[0])} pixels too long`);

  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const pages = String(pdf).match(/\/Type\s*\/Page\b/g).length;
  if (pages !== 1) throw new Error(`${name}: ${pages} pages`);
  const shot = await page.screenshot({ clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
  const grey = await page.evaluate(async (data) => {
    const picture = Object.assign(new Image(), { src: `data:image/png;base64,${data}` });
    await picture.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
    const c = canvas.getContext('2d');
    c.drawImage(picture, 0, 0);
    const { data: p } = c.getImageData(0, 0, canvas.width, canvas.height);
    let out = '';
    for (let i = 0; i < p.length; i += 8) out += String.fromCharCode((Math.round(p[i] / 17) << 4) | Math.round(p[i + 4] / 17));
    return btoa(out);
  }, shot.toString('base64'));
  const picture = png(WIDTH * SCALE, HEIGHT * SCALE, Buffer.from(grey, 'base64'));
  for (const [ext, data] of [['pdf', pdf], ['png', picture]]) {
    writeFileSync(`site/boards/${name}.${ext}`, data);
    console.log(`${name}.${ext}`.padEnd(10), `${Math.round(data.length / 1024)} KB`);
  }
  marks[name] = mark(html);
}
writeFileSync('site/boards/boards.json', `${JSON.stringify(marks, null, 1)}\n`);
await browser.close();
process.exit(0);
