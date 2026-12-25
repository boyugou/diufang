// The pictures for the App Store, from disposable simulators and a full-screen WebKit rendering of the Mac archive.
//
//   npm run ios && npm run mas
//   npm run vision       for a separate run with the vision argument
//   npx playwright-core install webkit
//   node scripts/store.mjs [zh|en] [iphone|ipad|mac|vision] [square|puzzle|lamp|lesson|review]
//
// They go into apple/build/store/, one set for each language and device.
// The app knows nothing of this. A copy of it gets a page that lays out the scene before the game begins.
import { webkit } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const build = join(dirname(fileURLToPath(import.meta.url)), '../apple/build');
const finished = (device) => join(build, device === 'vision' ? 'vision-simulator/Diufang.app' : 'simulator/Diufang.app');
const ID = 'com.boyugou.diufang';
const DEVICES = {
  vision: { type: 'com.apple.CoreSimulator.SimDeviceType.Apple-Vision-Pro-4K', size: '3840x2160' },
  iphone: { type: 'iPhone 17 Pro', size: '1206x2622' },
  mac: { size: '2880x1800' },
  ipad: { type: 'iPad Pro 13-inch (M5)', size: '2064x2752' },
};

/** The close game that the README shows as well. The first player wins it. */
const GAME = {
  setup: {
    ruleId: 'qifang',
    rule: { cols: 7, rows: 7, hand: [25, 24], centerFirst: 1, placeMode: 2, press: 2, pressFirst: 1, moveFirst: 1, slide: 1, square: 1, lineEdge: 3, lineInner: 3, loseBelow: 4, quiet: 20, quietResult: 1, diag: [0, 0, 0, 0, 0, 0] },
    seats: [{ kind: 'human' }, { kind: 'ai', level: 4 }],
    clock: null,
  },
  actions: [24, 30, 26, 25, 37, 11, 22, 10, 17, 19, 18, 39, 32, 15, 33, 9, 8, 3, 4, 2, 32776, 29, 1, 7, 38, 16, 23, 40, 34, 12, 31, 36, 28, 47, 5, 41, 48, 14, 46, 45, 44, 27, 20, 13, 0, 6, 21, 43, 42, 35, 32800, 32802, 19616, 32792, 17288, 20376, 21666, 32800, 21279, 32772, 20640, 17028, 32795, 18713, 16901, 21537, 32788, 17028, 32776, 18075, 32769, 18312, 20648, 16385, 32793, 21537, 32812, 19481, 22188, 32798, 16901, 20777, 17028, 32785, 20126, 17681, 19229, 32779, 18570, 32794, 17931, 20390, 22440, 17681, 17802, 17423, 19874, 32806, 18312, 32778, 21158, 18570, 32797, 21285, 32807, 22311, 20634, 19595, 32808, 21021, 17423, 20900, 32807, 32783, 17681, 17179, 17546, 32795, 19745, 18834, 32809, 21158, 19353, 20261, 32793, 19095, 21150, 16649, 22053, 32777, 18591, 18449, 19337, 21289, 16514, 32809, 21161, 17804, 21032, 32772, 16641, 20756, 16514, 32808, 21669, 20376, 18192, 19968, 18455, 21767, 18575, 22562, 21924, 32792, 17288, 18326, 32776, 17688, 18971, 18704, 20491, 16778, 20255, 19473, 32791, 19863, 20742, 20382, 32770, 32774, 17538, 17810, 16385, 20639, 17673, 18699, 17546, 19352, 16649, 32792, 20247, 16514, 17831, 17931, 21414, 16643, 20126, 32779, 17538, 19229, 32785, 18441, 32791, 20247, 17681, 19358, 32770],
  left: [0, 0],
  hints: 0,
  undos: 0,
};
/** The same, broken off after so many moves. */
const upTo = (n) => ({ ...GAME, actions: GAME.actions.slice(0, n) });

/** In the order of the store. The first has to say by itself what this is. `then` runs in the page. */
const SCENES = {
  square: {
    at: '#/game',
    // One move before a square.
    game: upTo(96),
    // For those who play by ear the board is made of buttons, so nobody has to aim.
    then: async (pause) => {
      for (const point of [27, 34]) {
        document.querySelector(`[data-p="${point}"]`).click();
        await pause(600);
      }
    },
  },
  puzzle: { at: '#/puzzles/qifang-240ce2', settings: { scene: 'snow', pieces: 'date' } },
  lamp: { at: '#/game', game: upTo(31), settings: { scene: 'lamp' } },
  // A few stones are laid out first.
  lesson: { at: '#/learn/double', settings: { scene: 'slate', pieces: 'yunzi' }, then: (pause) => pause(9000) },
  review: {
    at: '#/review/won',
    records: [{ ...GAME, id: 'won', date: Date.now(), result: { winner: 0, how: 'few' } }],
    settings: { scene: 'brick', pieces: 'pit' },
    // The whole game is gone over once before the turning point is known.
    then: async (pause) => {
      while (document.querySelector('.way')?.disabled !== false) await pause(200);
      await pause(20_000);
      document.querySelector('.way').click();
    },
  },
};

/** Runs in the page before anything of the game does. */
const lay = ({ lang, settings, game, records, at }, then) => {
  if (window.spatialBoard) {
    const post = window.spatialBoard;
    window.spatialBoard = (snapshot) => {
      window.snapshot = snapshot;
      post(snapshot);
    };
  }
  localStorage.setItem('diufang.lang', lang);
  localStorage.setItem('diufang.1.settings', JSON.stringify({ quality: 'high', sharp: 'full', ...settings }));
  if (game) localStorage.setItem('diufang.1.game', JSON.stringify(game));
  if (records) localStorage.setItem('diufang.1.records', JSON.stringify(records));
  history.replaceState(null, '', at);
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  addEventListener('load', async () => {
    while (!document.querySelector('#stage[data-ready]')) await pause(100);
    await pause(2500);
    await then(pause);
    await pause(5000);
    // The app keeps this like everything else, and so it can be read from outside.
    localStorage.setItem('diufang.picture', 'now');
  });
};

const simctl = (...args) => execFileSync('xcrun', ['simctl', ...args], { timeout: 120_000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
function stop(what) {
  console.error(what);
  process.exit(1);
}

const LANGS = ['zh', 'en'];
const wanted = process.argv.slice(2);
/** Those that were asked for, or all of them. */
const pick = (all) => (all.some((x) => wanted.includes(x)) ? all.filter((x) => wanted.includes(x)) : all);
const strange = wanted.find((x) => ![...LANGS, ...Object.keys(DEVICES), ...Object.keys(SCENES)].includes(x));
if (strange) stop(`There is no “${strange}” here. The first lines of this file say what can be asked for.`);
const devices = wanted.includes('vision') ? pick(Object.keys(DEVICES)) : pick(['iphone', 'ipad', 'mac']);
for (const key of devices) {
  if (key !== 'mac' && !existsSync(finished(key))) stop(`Build the simulator app with npm run ${key === 'vision' ? 'vision' : 'ios'} first.`);
}

const work = mkdtempSync(join(tmpdir(), 'diufang-store-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

/** Lays out one scene in a copy of the app, installs that, and takes the picture when the page says so. */
async function take(phone, lang, name, file, device) {
  let { then = async () => {}, ...scene } = SCENES[name];
  const copy = join(work, 'Diufang.app');
  if (device === 'vision' && name === 'square') {
    // Drive the same revision-checked input bridge as a pinch, including the move's destination.
    then = async (pause) => {
      for (const p of [27, 34]) {
        while (!window.snapshot?.ready || !window.snapshot.available.includes(p)) await pause(100);
        const turn = window.snapshot.revision;
        window.spatialInput(turn, p);
        while (window.snapshot?.revision === turn) await pause(100);
      }
      while (!window.snapshot?.taking) await pause(100);
    };
  }
  const seed = `<head><script>(${lay})(${JSON.stringify({ lang, ...scene })}, ${then})</script>`;
  if (!phone) return desktop(seed, file);
  rmSync(copy, { recursive: true, force: true });
  cpSync(finished(device), copy, { recursive: true });
  const page = join(copy, 'web/index.html');
  writeFileSync(page, readFileSync(page, 'utf8').replace('<head>', () => seed));
  simctl('install', phone, copy);
  simctl('launch', phone, ID);
  const kept = join(simctl('get_app_container', phone, ID, 'data'), `Library/Application Support/${ID}/games.json`);
  for (let i = 0; !(existsSync(kept) && readFileSync(kept, 'utf8').includes('diufang.picture')); i++) {
    if (i > 360) throw new Error(`The scene “${name}” does not come about.`);
    await pause(500);
  }
  if (device === 'vision') await pause(3200);
  simctl('io', phone, 'screenshot', '--type=jpeg', '--mask=ignored', file);
  simctl('uninstall', phone, ID);
}

// In full screen the Mac shows only its web view, with no title bar. Render the
// archived resources in a fresh WebKit context. All requests stay inside the bundle.
async function desktop(seed, file) {
  const resources = join(build, 'Diufang-Mac.xcarchive/Products/Applications/Diufang.app/Contents/Resources');
  const bridge = readFileSync(join(resources, 'bridge.js'), 'utf8');
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    page.on('pageerror', (error) => console.error(error.message));
    await page.addInitScript(`
      window.webkit = { messageHandlers: { app: { postMessage: async () => null } } };
      (${bridge})({ kept: null, way: '', insets: '0 0 0 0' });
    `);
    await page.route('https://localhost/**', (route) => {
      const url = new URL(route.request().url());
      // Only intercept bundle files. WebKit runs the engine in blob workers.
      const path = join(resources, 'web', url.pathname);
      if (url.pathname === '/') {
        const html = readFileSync(join(path, 'index.html'), 'utf8');
        return route.fulfill({ contentType: 'text/html', body: html.replace('<head>', () => seed) });
      }
      return existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
    });
    await page.goto('https://localhost/');
    await page.waitForFunction(() => localStorage.getItem('diufang.picture') === 'now', null, { timeout: 180_000 });
    await page.screenshot({ path: file, quality: 96 });
  } finally {
    await browser.close();
  }
}

for (const device of devices) {
  const { type, size } = DEVICES[device];
  const phone = type && simctl('create', `diufang-store-${device}`, type, ...[process.env.STORE_RUNTIME].filter(Boolean));
  try {
    if (phone) {
      simctl('boot', phone);
      simctl('bootstatus', phone);
      if (device !== 'vision') simctl('status_bar', phone, 'override', '--time', '9:41', '--batteryState', 'charged', '--batteryLevel', '100', '--wifiBars', '3', '--cellularBars', '4');
    }
    for (const lang of pick(LANGS)) {
      const folder = join(build, 'store', `${lang}-${device}`);
      mkdirSync(folder, { recursive: true });
      for (const name of pick(Object.keys(SCENES))) {
        const file = join(folder, `${1 + Object.keys(SCENES).indexOf(name)}-${name}.jpg`);
        await take(phone, lang, name, file, device);
        const [width, height] = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' }).match(/\d+$/gm);
        if (`${width}x${height}` !== size) throw new Error(`${file} has ${width} x ${height} pixels, and App Store Connect wants ${size}.`);
        console.log(relative(process.cwd(), file));
      }
    }
  } finally {
    if (phone) {
      try { simctl('shutdown', phone); } finally { simctl('delete', phone); }
    }
  }
}
