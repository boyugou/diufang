// Prints pages with a real browser: the sheets for the table, as a PDF and as a picture that one can send around, and
// the cards that a chat shows for a link. build.mjs asks for them. None of them is committed, but .cache/prints keeps
// them by what they were made from, so that another build makes only those that have changed.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';

const TYPES = { '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.html': 'text/html; charset=utf-8' };
/** A sheet of A4 as a screen has it. Its picture has twice as many points each way: enough for a printer in a shop. */
const A4 = { width: 794, height: 1123 };
const CARD = { width: 1200, height: 630 };
/** The letters of a sheet become smaller until everything has its place. Less than the last of these is hard to read. */
const SIZES = [1, 0.97, 0.94, 0.91, 0.88, 0.85, 0.82, 0.79];
const MAKER = readFileSync(fileURLToPath(import.meta.url));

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

/** In the browser: what does not fit in this size of letters, and by how much; and the words that are broken because there is no room for a whole one. */
function troubles(size) {
  document.documentElement.style.setProperty('--fit', size);
  const at = (s) => document.querySelector(s)?.getBoundingClientRect();
  const [beside, rules, foot, fits, head, panel, words] = ['.beside figure:last-child', '.rules', 'footer', '.fits', '.asking header', '.link .plaque', '.link .words'].map(at);
  const over = [];
  const room = (what, by) => by > 0.5 && over.push(`${what} by ${Math.ceil(by)} pixels`);
  if (words) room('the words on the card', panel.height - 500);
  else if (fits) {
    // What does not fit into two columns begins a third.
    const { scrollWidth, clientWidth } = document.querySelector('.fits');
    room('the questions', scrollWidth - clientWidth);
    room('the head of the sheet', head.bottom - fits.top);
    room('the columns', fits.bottom - foot.top);
  } else {
    const column = at('.beside');
    for (const e of document.querySelectorAll('.beside .d')) {
      const words = document.createRange();
      words.selectNodeContents(e);
      const { left, right } = words.getBoundingClientRect();
      room(`“${e.textContent}” beside the board`, Math.max(column.left - left, right - column.right) - 4);
    }
    room('what stands beside the board', beside.bottom - rules.top);
    room('the rules', rules.bottom - foot.top);
  }
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (texts.nextNode()) {
    // Chinese, Japanese and Thai may end a line at any place that the browser finds right.
    for (const { 0: word, index } of texts.currentNode.data.matchAll(/(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}])[\p{L}\p{M}\p{N}])+/gu)) {
      range.setStart(texts.currentNode, index);
      range.setEnd(texts.currentNode, index + word.length);
      const lines = new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top + r.height / 2)));
      if (lines.size > 1 && getComputedStyle(texts.currentNode.parentElement).writingMode === 'horizontal-tb') over.push(`a whole “${word}”`);
    }
  }
  return over;
}

/** In the browser: the grey of every point of a picture, two in a byte. */
async function greys(data) {
  const picture = Object.assign(new Image(), { src: `data:image/png;base64,${data}` });
  await picture.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
  const c = canvas.getContext('2d');
  c.drawImage(picture, 0, 0);
  const { data: p } = c.getImageData(0, 0, canvas.width, canvas.height);
  let out = '';
  for (let i = 0; i < p.length; i += 8) out += String.fromCharCode((Math.round(p[i] / 17) << 4) | Math.round(p[i + 4] / 17));
  return btoa(out);
}

/** The same page gives the same file, whenever it is printed. */
const undated = (pdf) => Buffer.from(pdf.toString('latin1').replace(/(?<=\/(?:Creation|Mod)Date \(D:)\d{14}/g, '20000101000000'), 'latin1');

/**
 * Prints pages, each to one or two files. `pages` has them by name: `{ html, kinds }`, with `pdf` and `png` for a sheet
 * and `jpg` for a card. `files` is what they ask for, by address. Returns what came out as `name.kind`.
 */
export async function prints(pages, files, root) {
  const out = new Map();
  const cache = join(root, '.cache/prints');
  mkdirSync(cache, { recursive: true });
  const kept = new Set();
  const waiting = [];
  for (const [name, { html, kinds }] of pages) {
    // Whatever it asks for has a name that changes with its content.
    const key = createHash('sha256').update(MAKER).update(html).digest('hex').slice(0, 20);
    const own = kinds.map((kind) => ({ kind, at: join(cache, `${key}.${kind}`) }));
    for (const { at } of own) kept.add(at);
    if (own.every(({ at }) => existsSync(at))) for (const { kind, at } of own) out.set(`${name}.${kind}`, readFileSync(at));
    else waiting.push({ name, html, own });
  }
  const again = out.size;
  if (waiting.length) {
    let browser;
    try {
      // With a graphics chip a point comes out a little darker now and then, and no two builds would have the same files.
      browser = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu'] });
    } catch (error) {
      throw new Error(`The sheets to print and the cards for chats are made with Google Chrome, and it did not start here: ${String(error.message).split('\n')[0]}\nnode site/build.mjs --pages builds the pages without them.`);
    }
    const print = async (page, { name, html, own }) => {
      const card = own[0].kind === 'jpg';
      await page.setViewportSize(card ? CARD : A4);
      const missing = [];
      const failed = (r) => missing.push(r.url());
      page.on('requestfailed', failed);
      await page.goto(`http://site.test/${name}.html`);
      await page.evaluate(() => document.fonts.ready);
      page.off('requestfailed', failed);
      if (missing.length) throw new Error(`${name}: ${missing.join(', ')} did not load`);
      let over;
      for (const size of SIZES) {
        over = await page.evaluate(troubles, size);
        if (!over.length) break;
      }
      if (over.length) throw new Error(`${name}: even with the smallest letters there is no room for ${over.join(', ')}. The text has to become shorter.`);
      for (const { kind, at } of own) {
        let data;
        if (kind === 'pdf') {
          data = undated(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
          const sheets = data.toString('latin1').match(/\/Type\s*\/Page\b/g).length;
          if (sheets !== 1) throw new Error(`${name}: ${sheets} pages instead of one`);
        } else if (kind === 'png') {
          const shot = await page.screenshot({ clip: { x: 0, y: 0, ...A4 } });
          data = png(A4.width * 2, A4.height * 2, Buffer.from(await page.evaluate(greys, shot.toString('base64')), 'base64'));
        } else data = await page.screenshot({ type: 'jpeg', quality: 82, clip: { x: 0, y: 0, ...CARD }, scale: 'css' });
        writeFileSync(at, data);
        out.set(`${name}.${kind}`, data);
      }
    };
    try {
      const context = await browser.newContext({ deviceScaleFactor: 2 });
      const html = new Map(waiting.map((w) => [`${w.name}.html`, w.html]));
      await context.route('**/*', (r) => {
        const at = new URL(r.request().url()).pathname.slice(1);
        const body = html.get(at) ?? files.get(at);
        return body ? r.fulfill({ body, contentType: TYPES[extname(at)] }) : r.abort();
      });
      await Promise.all(
        Array.from({ length: Math.min(4, cpus().length, waiting.length) }, async () => {
          const page = await context.newPage();
          for (let next = waiting.shift(); next; next = waiting.shift()) await print(page, next);
        }),
      );
    } finally {
      await browser.close();
    }
  }
  for (const f of readdirSync(cache)) if (!kept.has(join(cache, f))) rmSync(join(cache, f));
  return { out, again };
}
