import { readdirSync, readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { constants, gunzipSync, gzipSync } from 'node:zlib';
import { build, type Rollup } from 'vite';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { serve, type Ai, type Effort, type Level } from '../src/engine/ai';
import { Clock } from '../src/engine/clock';
import { Engine, Phase, type Scored } from '../src/engine/engine';
import { gunzip } from '../src/engine/gunzip';
import { Player } from '../src/engine/levels';
import { Pool, type Thread } from '../src/engine/pool';
import { fillHands, PRESETS, type RuleSpec } from '../src/engine/rules';
import { DECIDED, Split, type Question } from '../src/engine/split';

const at = (p: string) => new URL(p, import.meta.url);
const module = new WebAssembly.Module(readFileSync(at('../src/engine/diufang.wasm')));
const rule = (id: string) => PRESETS.find((p) => p.id === id)!.engine;

function engine(r: RuleSpec, actions: number[] = []) {
  const e = new Engine(module);
  e.setRule(r);
  e.setNet(null);
  e.searchInit(12);
  for (const a of actions) if (!e.apply(a)) throw new Error(`illegal action ${a}`);
  return e;
}

/** The first moves of a sensible game, or all of it if it is short. */
function opening(r: RuleSpec, length: number) {
  const e = engine(r);
  const actions: number[] = [];
  while (actions.length < length && e.view().phase !== Phase.Over) {
    const a = e.think(2, Infinity, Infinity)[0].action;
    e.apply(a);
    actions.push(a);
  }
  return actions;
}

const sorted = (l: number[]) => [...l].sort((a, b) => a - b);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** For tests that look at the time: a machine with much else to do may need another try. */
const busy = { retry: 3 };

describe('sharing a search', () => {
  /** What was known when a depth had been completed: its value, and the move to play at that moment. */
  interface Report {
    depth: number;
    score: number;
    best: Scored;
  }

  /** Lets workers that look things up in a table of true values answer in random order. */
  function simulate(truth: number[][], workers: number, error: () => number) {
    const reports: Report[] = [];
    const moves = truth.map((v, action) => ({ action, score: v[0], depth: 1 })).sort((a, b) => b.score - a.score);
    const split = new Split(moves, 0, () => {
      reports.push({ depth: split.depth - (split.settled ? 0 : 1), score: split.score, best: split.verdict()[0] });
    });
    const open: (Question | null)[] = Array.from({ length: workers }, () => null);
    for (let step = 0; !split.settled && reports.length < truth[0].length - 2; step++) {
      expect(step).toBeLessThan(20_000);
      open.forEach((q, w) => (open[w] = q ?? split.next(w)));
      const busy = open.flatMap((q, w) => (q ? [w] : []));
      expect(busy.length).toBeGreaterThan(0);
      const w = busy[Math.floor(Math.random() * busy.length)];
      const q = open[w]!;
      open[w] = null;
      split.answer(q, truth[q.action][Math.min(q.depth, truth[0].length) - 1] + error());
      open.forEach((x, i) => {
        if (!x || !split.moot(x)) return;
        split.forget(x);
        open[i] = null;
      });
    }
    return reports;
  }
  const noise = (spread: number) => Math.round((Math.random() - 0.5) * 2 * spread);
  const tree = (moves: number, depths: number, swing: number) =>
    Array.from({ length: moves }, () => {
      let v = noise(200);
      return Array.from({ length: depths }, () => (v += noise(swing)));
    });
  const tolerance = (value: number) => 14 + Math.abs(value) / 32;

  it('finds the best move and its value, whatever the order of the answers', () => {
    for (let k = 0; k < 150; k++) {
      const truth = tree(2 + Math.floor(Math.random() * 40), 8, k % 3 ? 40 : 800);
      for (const { depth, score, best } of simulate(truth, 1 + (k % 14), () => 0)) {
        const values = truth.map((v) => v[depth - 1]);
        const top = Math.max(...values);
        expect(Math.abs(top - score)).toBeLessThanOrEqual(tolerance(top));
        const real = truth[best.action][best.depth - 1];
        expect(Math.abs(real - best.score)).toBeLessThanOrEqual(2 * tolerance(real));
        // Only a move that was seen to be better one depth further on may displace the best one.
        const leaders = truth.filter((v) => top - v[depth - 1] <= tolerance(top));
        const good = leaders.includes(truth[best.action]) || leaders.some((v) => real >= v[best.depth - 1] - tolerance(real)) || real > score;
        expect(good).toBe(true);
      }
    }
  });

  it('never gets stuck when workers contradict each other', () => {
    for (let k = 0; k < 100; k++) expect(simulate(tree(20, 8, 60), 1 + (k % 14), () => noise(50)).length).toBe(6);
  });
});

describe('unpacking without the help of the browser', () => {
  const same = (z: Uint8Array) => expect(Buffer.compare(gunzip(z), gunzipSync(z))).toBe(0);

  it('reads every network that is shipped', () => {
    const dir = at('../src/nets/');
    const files = readdirSync(dir).filter((f) => f.endsWith('.gz'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) same(readFileSync(new URL(f, dir)));
  });

  it('reads every way there is to pack something', () => {
    const { Z_DEFAULT_STRATEGY, Z_FIXED, Z_HUFFMAN_ONLY, Z_RLE } = constants;
    for (const size of [0, 1, 300, 70_000, 200_000])
      for (const spread of [1, 4, 256]) {
        const data = Uint8Array.from({ length: size }, () => Math.random() ** 3 * spread);
        for (const strategy of [Z_DEFAULT_STRATEGY, Z_FIXED, Z_HUFFMAN_ONLY, Z_RLE]) for (const level of [0, 1, 9]) same(gzipSync(data, { level, strategy }));
      }
  });

  it('skips the name some tools put into the header', () => {
    const z = gzipSync('stone by stone');
    const named = Buffer.concat([z.subarray(0, 3), Buffer.from([8]), z.subarray(4, 10), Buffer.from('net.bin\0'), z.subarray(10)]);
    same(named);
  });
});

describe('clock', () => {
  it('stands still while stopped, and its timers with it', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    onTestFinished(() => void vi.useRealTimers());
    const clock = new Clock();
    let rang = 0;
    const began = clock.now();
    clock.after(60, () => rang++);
    const cancel = clock.after(60, () => (rang += 100));
    cancel();
    vi.advanceTimersByTime(20);
    clock.stop();
    const at = clock.now();
    clock.after(10, () => rang++);
    vi.advanceTimersByTime(100);
    expect(clock.now()).toBe(at);
    expect(rang).toBe(0);
    clock.start();
    vi.advanceTimersByTime(39);
    expect(rang).toBe(1);
    vi.advanceTimersByTime(1);
    expect(rang).toBe(2);
    expect(clock.now() - began).toBe(60);
  });
});

describe('levels', () => {
  const network = (id: string) => new Uint8Array(gunzipSync(readFileSync(at(`../src/nets/${id}.bin.gz`))));
  const player = (r: RuleSpec, net: Uint8Array | null = null) => {
    const p = new Player(() => new Engine(module));
    p.setRule(r, net);
    return p;
  };
  /** Boards nobody has trained a network for. */
  const own = [
    { cols: 4, rows: 4, placeMode: 1 },
    { cols: 5, rows: 6, placeMode: 3, lineInner: 2, press: 1, pressBonus: 1 },
    { cols: 8, rows: 8, placeMode: 2, lineEdge: 3, lineInner: 3, slide: 1 },
  ].map((o) => fillHands({ ...rule('wufang'), ...o }));

  it('play whole games on every rule set, with a network and without', () => {
    const sets = [...PRESETS.map((p) => ({ r: p.engine, net: network(p.id) })), ...own.map((r) => ({ r, net: null }))];
    for (const { r, net } of sets) {
      const p = player(r, net);
      const e = engine(r);
      const actions: number[] = [];
      while (e.view().phase !== Phase.Over) {
        const level = (1 + (actions.length % 5)) as Exclude<Level, 6>;
        const [best] = p.choose({ start: null, actions }, level, Infinity);
        expect(e.apply(best.action)).not.toBeNull();
        actions.push(best.action);
      }
    }
  });

  it('are worth climbing: each is far better than the one before last', () => {
    const sets = [{ r: rule('wufang'), net: network('wufang') }, { r: own[1], net: null }];
    for (const { r, net } of sets)
      for (const level of [3, 4, 5] as const) {
        const p = player(r, net);
        const e = engine(r);
        const games = 16;
        let score = 0;
        for (let k = 0; k < games; k++) {
          const actions: number[] = [];
          e.reset();
          while (e.view().phase !== Phase.Over) {
            const [best] = p.choose({ start: null, actions }, e.view().side === k % 2 ? level : ((level - 2) as 1 | 2 | 3), Infinity);
            e.apply(best.action);
            actions.push(best.action);
          }
          const { winner } = e.view();
          score += winner === 2 ? 0.5 : winner === k % 2 ? 1 : 0;
        }
        // About nine games in ten are expected.
        expect(score, `level ${level}`).toBeGreaterThan(games / 2);
      }
  });

  it('finish a game that is won', () => {
    const r = rule('wufang');
    const p = player(r, network('wufang'));
    const e = engine(r);
    let chances = 0, taken = 0;
    for (let game = 0; game < 12; game++) {
      const actions: number[] = [];
      const after = (...more: number[]) => {
        e.reset();
        for (const a of [...actions, ...more]) e.apply(a);
        return e.view();
      };
      for (let v = after(); v.phase !== Phase.Over; v = after()) {
        const { side } = v;
        const wins = (v.phase === Phase.Move ? e.actions() : []).filter((a) => {
          let next = after(a);
          while (next.phase !== Phase.Over && next.side === side) {
            e.apply(e.actions()[0]);
            next = e.view();
          }
          return next.phase === Phase.Over && next.winner === side;
        });
        const [best] = p.choose({ start: null, actions }, 5, Infinity);
        if (wins.length) {
          chances++;
          if (wins.includes(best.action)) taken++;
        }
        actions.push(best.action);
      }
    }
    // Once in a hundred times or so it is overlooked.
    expect(chances).toBeGreaterThan(5);
    expect(taken).toBeGreaterThan(chances * 0.7);
  });

  it('still answer when there is no time at all', () => {
    const r = rule('qifang');
    const p = player(r);
    for (const actions of [opening(r, 20), opening(r, 60)]) {
      const e = engine(r, actions);
      for (const level of [1, 2, 3, 4, 5] as const) expect(e.actions()).toContain(p.choose({ start: null, actions }, level, 0)[0].action);
    }
  });
});

describe('service', () => {
  let source = '';
  let pool: Pool;
  let ai: Ai;
  const threads = new Set<Worker>();

  /** The worker as it ships, on a real thread. */
  function thread(): Thread {
    const w = new Worker(source, { eval: true });
    threads.add(w);
    const terminate = () => {
      threads.delete(w);
      void w.terminate();
    };
    const t: Thread = { postMessage: (m) => w.postMessage(m), onmessage: null, onerror: null, terminate };
    w.on('message', (data) => t.onmessage?.({ data }));
    w.on('error', (e) => t.onerror?.(e));
    return t;
  }

  beforeAll(async () => {
    const entry = at('../src/engine/worker.ts').pathname;
    const out = (await build({ configFile: false, logLevel: 'silent', build: { write: false, lib: { entry, formats: ['es'] } } })) as Rollup.RollupOutput[];
    // Node hands over a thousand messages of one channel before it turns to the next, so a worker that
    // rings its own bell would hear nothing else for seconds. Browsers take turns, and so does this one.
    source = `const { parentPort } = require('node:worker_threads');
      globalThis.self = globalThis;
      globalThis.MessageChannel = class {
        port1 = {};
        port2 = { postMessage: () => setImmediate(() => this.port1.onmessage()) };
      };
      globalThis.postMessage = (m) => parentPort.postMessage(m);
      parentPort.on('message', (data) => self.onmessage({ data }));
      ${out[0].output[0].code}`;
    pool = new Pool(16, { thread, module, net: async () => null });
    ai = serve(pool, (e) => ({ light: 1, normal: 3, full: 4 })[e]);
    await ai.setRule(rule('qifang'));
  }, 60_000);
  afterAll(() => ai.dispose());

  const seven = rule('qifang');
  const outcome = (p: Promise<unknown>) => p.then(() => 'done', (e: Error) => e.name);
  const legal = (r: RuleSpec, actions: number[]) => sorted(engine(r, actions).actions());

  it('analyses: all moves, a playable line, updates that go deeper', busy, async () => {
    const actions = opening(seven, 20);
    const depths: number[] = [];
    const t = await ai.analyse({ start: null, actions }, { ms: 300, onUpdate: (u) => depths.push(u.depth) });
    expect(sorted(t.moves.map((m) => m.action))).toEqual(legal(seven, actions));
    expect(t.line[0]).toBe(t.moves[0].action);
    expect(t.line.length).toBeGreaterThan(8);
    expect(() => engine(seven, [...actions, ...t.line])).not.toThrow();
    expect(depths.length).toBeGreaterThan(0);
    expect(depths).toEqual(sorted(depths));
  });

  it('ranks every move at one depth, and a fair one, whatever the rules', busy, async () => {
    for (const { engine: r } of PRESETS) {
      await ai.setRule(r);
      for (const length of [14, 30]) {
        const actions = opening(r, length);
        const pos = { start: null, actions };
        let t = await ai.rank(pos, { ms: 100 });
        // On a busy machine a moment may be too short, but not a few seconds.
        if (t.depth < 5) t = await ai.rank(pos, { ms: 3000 });
        const { moves, depth } = t;
        expect(sorted(moves.map((m) => m.action))).toEqual(legal(r, actions));
        expect(moves.every((m) => m.depth === depth)).toBe(true);
        expect(moves.map((m) => m.score)).toEqual(sorted(moves.map((m) => m.score)).reverse());
        if (moves.length > 1 && Math.abs(moves[0].score) < DECIDED) expect(depth).toBeGreaterThan(4);
      }
    }
    await ai.setRule(seven);
  });

  it('answers at once when there is one move, and copes when there is none', async () => {
    const forced = await ai.analyse({ start: null, actions: [] }, { ms: 5000 });
    expect(forced.moves.map((m) => m.action)).toEqual([24]);
    const lost = engine(seven, opening(seven, 60)).save();
    lost[1] = Phase.Over;
    expect((await ai.analyse({ start: lost, actions: [] }, { ms: 5000 })).moves).toEqual([]);
  });

  it('gives way at once when aborted, and is ready for the next request', busy, async () => {
    const pos = { start: null, actions: opening(seven, 16) };
    expect(await outcome(ai.analyse(pos, { ms: 5000, signal: AbortSignal.abort() }))).toBe('AbortError');
    const calls = [
      (signal: AbortSignal) => ai.analyse(pos, { ms: 5000, signal }),
      (signal: AbortSignal) => ai.rank(pos, { ms: 5000, signal }),
      (signal: AbortSignal) => ai.choose(pos, 6, { signal }),
      (signal: AbortSignal) => ai.choose(pos, 2, { signal }),
    ];
    for (let k = 0; k < 24; k++) {
      const stop = new AbortController();
      const running = outcome(calls[k % 4](stop.signal));
      const queued = outcome(calls[(k + 1) % 4](stop.signal));
      await sleep(Math.random() * 40);
      const t = performance.now();
      stop.abort();
      expect([await running, await queued]).toEqual(['AbortError', 'AbortError']);
      // Left alone, it would go on for five seconds.
      expect(performance.now() - t).toBeLessThan(1000);
      expect(sorted((await ai.analyse(pos, { ms: 20 })).moves.map((m) => m.action))).toEqual(legal(seven, pos.actions));
    }
  });

  it('keeps overlapping requests and changes of rules apart', async () => {
    const [a, b] = [opening(seven, 12), opening(seven, 31)];
    const five = rule('wufang');
    const first = ai.analyse({ start: null, actions: a }, { ms: 80 });
    const second = ai.rank({ start: null, actions: b }, { ms: 80 });
    const swap = ai.setRule(five);
    const third = ai.analyse({ start: null, actions: [12] }, { ms: 80 });
    expect(sorted((await first).moves.map((m) => m.action))).toEqual(legal(seven, a));
    expect(sorted((await second).moves.map((m) => m.action))).toEqual(legal(seven, b));
    await swap;
    expect(sorted((await third).moves.map((m) => m.action))).toEqual(legal(five, [12]));
    await ai.setRule(seven);
  });

  it('works as hard as it is told to, from the next request on', busy, async () => {
    const pos = { start: null, actions: opening(seven, 16) };
    const time = async (effort: Effort) => {
      ai.setEffort(effort);
      const t = performance.now();
      await ai.analyse(pos, { ms: 300 });
      return { workers: threads.size, ms: performance.now() - t };
    };
    const running = ai.analyse(pos, { ms: 100 });
    const full = time('full');
    await running;
    expect(threads.size).toBe(3);
    expect((await full).workers).toBe(4);
    const light = await time('light');
    expect(light.workers).toBe(1);
    expect(light.ms).toBeLessThan((await full).ms);
    expect((await time('normal')).workers).toBe(3);
  });

  it('computes nothing while the page is hidden, and goes on afterwards', busy, async () => {
    onTestFinished(() => pool.hold(false));
    const actions = opening(seven, 16);
    let done = false;
    const running = ai.analyse({ start: null, actions }, { ms: 150 }).finally(() => (done = true));
    await sleep(50);
    pool.hold(true);
    const waiting = ai.choose({ start: null, actions }, 5);
    await sleep(150);
    const before = [...threads].map((w) => [w, w.performance.eventLoopUtilization()] as const);
    await sleep(300);
    for (const [w, then] of before) expect(w.performance.eventLoopUtilization(then).utilization).toBeLessThan(0.05);
    expect(done).toBe(false);
    pool.hold(false);
    expect(sorted((await running).moves.map((m) => m.action))).toEqual(legal(seven, actions));
    expect(legal(seven, actions)).toContain((await waiting).moves[0].action);
  });

  it('replaces a worker that broke down', async () => {
    const pos = { start: null, actions: opening(seven, 16) };
    const hurt = outcome(ai.analyse(pos, { ms: 5000 }));
    await sleep(60);
    [...threads][0].emit('error', new Error('out of memory'));
    expect(await hurt).toBe('Error');
    expect((await ai.analyse(pos, { ms: 60 })).moves.length).toBe(legal(seven, pos.actions).length);
  });

  it('begins without the network on a slow line, and takes it up between two questions once it is there', async () => {
    const nets: (Uint8Array | null)[] = [];
    let deliver!: (net: Uint8Array) => void;
    const stub: Thread = { postMessage: (m) => m.t === 'rule' && nets.push(m.net), onmessage: null, onerror: null, terminate: () => {} };
    const slow = new Pool(16, { thread: () => stub, module, net: () => new Promise((r) => (deliver = r)) });
    const question = () => slow.run(async (crew) => crew.ask(0, { t: 'line', action: 0 }, () => {}));
    await slow.setRule(seven);
    await question();
    expect(nets).toEqual([null]);
    const net = new Uint8Array(3);
    deliver(net);
    await sleep(0);
    expect(nets).toEqual([null]);
    await question();
    expect(nets).toEqual([null, net]);
    slow.dispose();
  });
});
