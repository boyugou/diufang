// How evenly the levels are spaced: each of the levels 2 to 5 plays the one below. How strong 4 and 5
// are depends on the network, so measure after training one. If a step has become too steep or too
// flat, look for new numbers, put them into WHIMS in src/engine/levels.ts and measure again:
//
//   node scripts/levels.mjs [id]             how often each level beats the one below
//   node scripts/levels.mjs [id] --search    finds the numbers that make the steps even, and prints the row
//   … --from 4                               leaves the levels below as they are, which no network changes
//
// Without an id it goes through all presets. With 6 threads that takes about 8 minutes, and 9 for a
// search; a single preset takes between 20 seconds and 2 minutes. --games 200 gives a rough idea in a
// tenth of the time, where 2000 a step are usual. THREADS=6 in front leaves the other cores free.
// Two searches differ by about 5 %, which is one point of a win rate.
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path));
const presets = JSON.parse(read('rules/presets.json'));

/** The share of the points a level should take from the one below. */
const TARGET = 0.78;
/** Where a search sets out. It gets there from far away too, so one row does for all. Level 1 stays as it is: the lessons count on it. */
const START = [155, 120, 90, 300, 200];
const ROUNDS = 20;

if (isMainThread) await main();
else await serve();

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { search: { type: 'boolean' }, games: { type: 'string', default: '2000' }, from: { type: 'string', default: '2' } },
  });
  const known = presets.map((p) => p.id);
  const unknown = positionals.find((id) => !known.includes(id));
  if (unknown) {
    console.error(`No preset is called ${unknown}. There are ${known.join(', ')}.`);
    process.exit(1);
  }
  const ids = positionals.length ? positionals : known;
  const games = Number(values.games);
  const from = Number(values.from);
  const levels = [2, 3, 4, 5].filter((level) => level >= from);
  const code = await bundle();
  const threads = Array.from({ length: Number(process.env.THREADS ?? availableParallelism()) }, () => new Worker(new URL(import.meta.url), { workerData: code }));

  /** Has a level play the one below, with changing sides, and returns its share of the points. */
  const play = async (id, level, count, row) => {
    let begun = 0, points = 0;
    await Promise.all(
      threads.map(async (thread) => {
        while (begun < count) {
          thread.postMessage({ id, level, side: begun++ % 2, row });
          const [won] = await once(thread, 'message');
          points += won;
        }
      }),
    );
    return points / count;
  };

  /**
   * Walks towards the unevenness at which the level takes its share. The strides get shorter each time
   * the direction changes, and the second half of the way is averaged.
   */
  const search = async (id, level, row) => {
    let at = Math.log(row[level - 1]);
    let turns = 1, before = 0, sum = 0;
    for (let round = 0; round < ROUNDS; round++) {
      const off = (await play(id, level, 2 * Math.ceil(games / ROUNDS / 2), row.with(level - 1, Math.exp(at)))) - TARGET;
      if (round >= ROUNDS / 2) sum += at;
      if (off * before < 0) turns++;
      before = off;
      at += (4 / turns) * off;
    }
    return Math.round(Math.exp(sum / (ROUNDS / 2)));
  };

  if (values.search) {
    const { WHIMS } = await import(code);
    for (const id of ids) {
      let row = from > 2 ? WHIMS[id] : START;
      for (const level of levels) row = row.with(level - 1, await search(id, level, row));
      console.log(`  ${id}: [${row.join(', ')}],`);
    }
  } else {
    console.log(`Points of the higher level in ${games} games, in percent, give or take ${(200 * Math.sqrt((TARGET * (1 - TARGET)) / games)).toFixed(1)}\n`);
    console.log(' '.repeat(8) + levels.map((level) => `${level} : ${level - 1}`.padStart(8)).join(''));
    for (const id of ids) {
      const steps = [];
      for (const level of levels) steps.push(await play(id, level, games));
      console.log(id.padEnd(8) + steps.map((share) => (100 * share).toFixed(1).padStart(8)).join(''));
    }
  }
  for (const thread of threads) thread.terminate();
}

/** The engine and the levels are TypeScript. This makes one script of them, as an address any thread can import. */
async function bundle() {
  const { build } = await import('vite');
  const entry = "export { Engine, Phase } from '/src/engine/engine'; export { Player, WHIMS } from '/src/engine/levels';";
  const { output } = await build({
    root,
    configFile: false,
    logLevel: 'error',
    build: { ssr: true, write: false, rollupOptions: { input: 'entry' } },
    plugins: [{ name: 'entry', resolveId: (id) => (id === 'entry' ? id : null), load: (id) => (id === 'entry' ? entry : null) }],
  });
  return 'data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64');
}

/** What a thread does: it plays the games it is told to and answers each with the points of the higher level. */
async function serve() {
  const { Engine, Phase, Player } = await import(workerData);
  const wasm = new WebAssembly.Module(read('src/engine/diufang.wasm'));
  const board = new Engine(wasm);
  // One for each side, because opponents do not share their form of the day.
  const players = [0, 1].map(() => new Player(() => new Engine(wasm)));
  let ready = '';
  parentPort.on('message', ({ id, level, side, row }) => {
    if (id !== ready) {
      const { engine: rule } = presets.find((p) => p.id === id);
      const net = gunzipSync(read(`src/nets/${id}.bin.gz`));
      board.setRule(rule);
      for (const p of players) p.setRule(rule, net);
      ready = id;
    }
    if (row) for (const p of players) p.whims = row;
    board.reset();
    const actions = [];
    let now = board.view();
    while (now.phase !== Phase.Over) {
      const [{ action }] = players[now.side].choose({ start: null, actions }, now.side === side ? level : level - 1, Infinity);
      board.apply(action);
      actions.push(action);
      now = board.view();
    }
    parentPort.postMessage(now.winner === 2 ? 0.5 : now.winner === side ? 1 : 0);
  });
}
