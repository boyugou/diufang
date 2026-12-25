// Builds the website into site/dist: the pages, the sheets and cards that are printed from them, the game under play/,
// and what can be taken home.
//
//   npm run site                      everything, from the beginning
//   node site/build.mjs               the same with the game that is in dist/
//   node site/build.mjs --pages       the pages alone, for a quick look: needs neither the game nor a browser
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from './load.mjs';
import { prints } from './prints.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'site/dist');
const quick = process.argv.includes('--pages');
process.chdir(root);
const seconds = () => `${(performance.now() / 1000).toFixed(1)} s`;

async function build() {
  const { assets, downloads, drawn, lists, news, pages, printed, size } = await load('/site/make.tsx');
  const { html, apk } = downloads();
  if (!quick && !(existsSync(html) && existsSync('dist/index.html'))) throw new Error('dist/ does not hold the whole game. `npm run site` builds it first.');
  const { files, names } = await assets();
  const written = pages(names, { html: existsSync(html) ? size(html) : 0, apk: apk && size(apk) });
  console.log(`${written.size} pages after ${seconds()}`);
  for (const line of news()) console.log(line);
  if (!quick) {
    const made = await prints(drawn(names), files, root);
    for (const [name, address] of printed()) files.set(address, made.out.get(name));
    console.log(`${made.out.size} sheets and cards after ${seconds()}, ${made.again} of them from .cache/prints`);
  }
  for (const [name, page] of written) files.set(name, page.html);
  for (const [name, text] of Object.entries(lists())) files.set(name, text);

  // What was there before goes only now that all of the new one is there.
  rmSync(out, { recursive: true, force: true });
  for (const [name, data] of files) {
    mkdirSync(dirname(join(out, name)), { recursive: true });
    writeFileSync(join(out, name), data);
  }
  if (!quick) {
    cpSync('dist', join(out, 'play'), { recursive: true, filter: (f) => !f.endsWith('diufang.html') });
    cpSync(html, join(out, 'diufang.html'));
    if (apk) cpSync(apk, join(out, 'diufang.apk'));
  }
  console.log(`site/dist: ${files.size} files${quick ? '' : ', the game'}${apk && !quick ? ', the Android app' : ''}, ${seconds()}`);
}

build().then(
  () => process.exit(0),
  (error) => {
    console.error(`The website was not built. ${error.message}`);
    process.exit(1);
  },
);
