import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Ai } from '../src/engine/ai';
import { Engine, fromOf, Phase } from '../src/engine/engine';
import { presetById } from '../src/engine/rules';
import { Match, type Far } from '../src/game/match';
import { records, saved, shelve, streak, tally, type Saved, type Setup } from '../src/game/store';
import { Table } from '../src/game/table';
import type { Stage } from '../src/scene/stage';

const wasm = new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url)));
const wufang = presetById('wufang')!.engine;
const MINUTE = 60_000;
const setup: Setup = { ruleId: 'wufang', rule: wufang, seats: [{ kind: 'human' }, { kind: 'human' }], clock: { game: 30 * MINUTE, turn: MINUTE, byStones: true } };

/** A board nobody looks at, where nothing takes any time. */
function sit() {
  const nothing = () => {};
  const stage = { near: false, time: { finish: nothing, wait: async () => {} }, layout: { point: () => ({ distanceTo: () => 0 }) }, play: async () => {} };
  for (const f of ['arrange', 'aim', 'mark', 'untie', 'carry', 'putBack', 'refuse', 'hop', 'whole']) Object.assign(stage, { [f]: nothing });
  return new Table(stage as unknown as Stage, new Engine(wasm));
}
const ai = { setRule: async () => {}, analyse: () => new Promise(() => {}), choose: () => new Promise(() => {}) } as unknown as Ai;
const page = { hidden: false };

function begin(from: Saved | null = null, far: Far | null = null) {
  const m = new Match(sit(), from?.setup ?? setup, ai, from, false, far);
  m.begin();
  return m;
}
/** Plays whatever is allowed until something is so. */
async function until(m: Match, ready: () => boolean) {
  let k = 5;
  for (let i = 0; i < 200 && !ready(); i++) {
    const all = m.table.options;
    m.play(all[(k = (k * 16807) % 2147483647) % all.length]);
    await m.settled;
  }
  expect(ready()).toBe(true);
}
const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000);

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', page);
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'] });
  page.hidden = false;
  saved.value = null;
  records.value = [];
});
afterEach(() => vi.useRealTimers());

it('goes on with the rest of the turn, also if a stone is still to be taken', async () => {
  const m = begin();
  await until(m, () => m.table.view.value.phase === Phase.Press && m.table.last.value!.phase === Phase.Place);
  await until(m, () => m.table.view.value.phase === Phase.Move);
  // Whoever has made a square owes himself a stone, and it is still his turn.
  await until(m, () => m.table.view.value.pending > 0 && m.table.last.value!.side === m.table.view.value.side);
  await seconds(20);
  expect(m.turnLeft.value / 1000).toBeCloseTo(40, 0);
  // The rest is written down every five seconds.
  for (let visit = 0; visit < 3; visit++) {
    // The page is gone without a word, and there again.
    vi.clearAllTimers();
    const again = begin(saved.value);
    expect(Math.abs(again.turnLeft.value - 42_500)).toBeLessThan(2_600);
    await seconds(0.1);
    expect(again.result.value).toBeNull();
  }
});

it('goes on with a game that began from a position somebody had set up', async () => {
  const first = begin({ setup, actions: [], left: [0, 0], hints: 0, undos: 0 });
  await until(first, () => first.table.view.value.phase === Phase.Move);
  const from = [...new Uint8Array(first.table['engine'].save())];
  const calm: Setup = { ...setup, clock: null };
  first.close();
  saved.value = null;

  const m = begin({ setup: calm, start: from, actions: [], left: [0, 0], hints: 0, undos: 1 });
  expect(m.table.view.value.phase).toBe(Phase.Move);
  expect(m.canUndo).toBe(false);
  m.play(m.table.options[0]);
  await m.settled;
  // The page is gone, and there again.
  const again = begin(JSON.parse(JSON.stringify(saved.value)) as Saved);
  expect(again.table.actions).toEqual(m.table.actions);
  expect(again.table.view.value).toEqual(m.table.view.value);
  again.undo();
  expect([...again.table['engine'].save()]).toEqual(from);
  await until(again, () => again.table.length.value === 6);
  again.resign();
  await again.settled;
  expect(records.value[0]).toMatchObject({ start: from, actions: again.table.actions, result: { how: 'resign' } });

  // Broken off after a single move it is in the book as well: from there, that may have been the whole point.
  const short = begin({ setup: calm, start: from, actions: [], left: [0, 0], hints: 0, undos: 0 });
  short.play(short.table.options[0]);
  await short.settled;
  expect(shelve()).toBe(true);
  expect(records.value[0]).toMatchObject({ id: short.id, start: from, result: { how: 'open' } });

  // One that only another version could begin from is an empty board.
  const odd = begin({ setup: calm, start: [1, 2, 3], actions: [7, 8], left: [0, 0], hints: 0, undos: 0 });
  expect([odd.table.view.value.phase, odd.table.length.value]).toEqual([Phase.Place, 0]);
});

it('counts no game against the machine that began from a position somebody had set up', async () => {
  const first = begin();
  await until(first, () => first.table.view.value.phase === Phase.Move);
  const start = [...new Uint8Array(first.table['engine'].save())];
  const alone: Setup = { ...setup, seats: [{ kind: 'human' }, { kind: 'ai', level: 6 }], clock: null };
  const from: Saved = { setup: alone, start, actions: [], left: [0, 0], hints: 0, undos: 0 };
  tally.value = {};
  const m = begin(from);
  // Once more from there, and not from the empty board.
  expect(m.again).toEqual(from);
  m.play(m.table.options[0]);
  await m.settled;
  m.resign();
  await m.settled;
  expect(records.value[0]).toMatchObject({ start, actions: m.table.actions, result: { winner: 1, how: 'resign' } });
  expect([tally.value, streak.value.now]).toEqual([{}, 0]);

  const usual = begin({ ...from, start: undefined, actions: first.table.actions });
  usual.resign();
  await usual.settled;
  expect(usual.again).toBeNull();
  expect(tally.value).toEqual({ 'wufang.6': [0, 1, 0] });
});

it('has no result in the book any more once the last turn is taken back', async () => {
  const m = begin({ setup: { ...setup, ruleId: null, rule: { ...wufang, quiet: 5 }, clock: null }, actions: [], left: [0, 0], hints: 0, undos: 0 });
  const over = () => !!m.result.value;
  await until(m, over);
  const { how } = m.result.value!;
  expect(records.value.map((r) => r.result.how)).toEqual([how]);
  m.undo();
  expect(records.value.map((r) => [r.result.how, r.actions.length])).toEqual([['open', m.table.length.value]]);
  expect(saved.value!.id).toBe(records.value[0].id);
  await until(m, over);
  expect(records.value.map((r) => r.result)).toEqual([m.result.value]);
});

const calm: Saved = { setup: { ...setup, clock: null }, actions: [], left: [0, 0], hints: 0, undos: 0 };

it('loses no game when there are two windows', async () => {
  const a = begin(calm);
  await until(a, () => a.table.length.value === 8);
  const b = begin({ ...calm });
  await until(b, () => b.table.length.value === 6);
  const book = () => Object.fromEntries(records.value.map((r) => [r.id === a.id ? 'a' : 'b', `${r.actions.length} ${r.result.how}`]));
  expect(book()).toEqual({ a: '8 open' });
  await until(a, () => a.table.length.value === 9);
  expect([book(), saved.value!.id]).toEqual([{ a: '8 open', b: '6 open' }, a.id]);
  b.resign();
  await b.settled;
  expect([book(), saved.value!.id]).toEqual([{ a: '8 open', b: '6 resign' }, a.id]);
});

it('hears of it when its game is played on in another window', async () => {
  const a = begin(calm);
  await until(a, () => a.table.length.value === 8);
  expect(a.news).toBeNull();
  const b = begin(saved.value);
  await until(b, () => b.table.length.value === 10);
  expect(b.news).toBeNull();
  expect(a.news).toMatchObject({ from: { actions: b.table.actions }, ended: null });
  a.close(false);
  expect(saved.value!.actions).toEqual(b.table.actions);
  const c = begin(saved.value);
  b.resign();
  expect(c.news).toMatchObject({ from: { actions: b.table.actions }, ended: { result: { how: 'resign' } } });
});

it('ends only once, and not at all if the last turn is taken back at once', async () => {
  const m = begin({ ...calm, setup: { ...calm.setup, ruleId: null, rule: { ...wufang, quiet: 5 } } });
  await until(m, () => m.table.length.value === 12);
  m.play(m.table.options[0]);
  m.resign();
  m.undo();
  await m.settled;
  expect([m.result.value, records.value.map((r) => r.result.how)]).toEqual([null, ['open']]);
  // Whoever gives up while the last stone is still falling.
  for (let k = 5; m.table.view.value.phase !== Phase.Over; ) {
    const all = m.table.options;
    await m.settled;
    m.play(all[(k = (k * 16807) % 2147483647) % all.length]);
  }
  m.resign();
  await m.settled;
  expect(m.result.value!.how).not.toBe('resign');
  expect(records.value.map((r) => r.result)).toEqual([m.result.value]);
});

it('begins with the stones of the last game going back from where they lie', () => {
  const table = sit();
  const given: number[] = [];
  Object.assign(table.stage, { arrange: (_: unknown, seconds: number) => given.push(seconds) });
  for (let k = 0; k < 2; k++) new Match(table, setup, ai).begin();
  expect(given).toEqual([0, 0.6]);
});

it('has nobody hold a stone any more once the game is over, however it ended', async () => {
  let held = false;
  for (const end of ['resign', 'agree', 'time'] as const)
    for (const phase of [Phase.Place, Phase.Move]) {
      const m = new Match(sit(), { ...setup, clock: { game: 5 * MINUTE, turn: 0, byStones: false } }, ai);
      Object.assign(m.table.stage, { near: true, carry: () => (held = true), putBack: () => (held = false), play: async () => void (held = false) });
      m.begin();
      if (phase === Phase.Move) await until(m, () => m.table.view.value.phase === Phase.Move && !m.table.view.value.pending);
      const { options } = m.table;
      m.table.press(phase === Phase.Move ? fromOf(options[0]) : 0);
      if (phase === Phase.Move) m.table.release(fromOf(options[0]));
      expect(held).toBe(true);
      if (end === 'time') await seconds(6 * 60);
      else m[end]();
      await m.settled;
      expect([m.result.value!.how, held, m.table.picked.value]).toEqual([end === 'agree' ? 'agreed' : end, false, null]);
      m.close();
    }
});

it('gives a whole turn to a game that comes out of the book', async () => {
  const m = begin();
  await until(m, () => m.table.view.value.phase === Phase.Move && m.table.view.value.pending > 0);
  await seconds(50);
  m.close();
  shelve();
  const again = begin(records.value[0]);
  expect(again.turnLeft.value).toBe(MINUTE);
  await seconds(30);
  expect(again.result.value).toBeNull();
  await seconds(31);
  expect(again.result.value?.how).toBe('slow');
});

it('gives a whole turn to whoever has two in a row', async () => {
  const yanan = presetById('yanan')!;
  const m = new Match(sit(), { ...setup, ruleId: yanan.id, rule: yanan.engine }, ai);
  m.begin();
  const next = () => m.table.view.value;
  // In Yan'an the second player is also the second to take a stone in the exchange, and the first to move.
  await until(m, () => next().phase === Phase.Press && next().side === 1);
  await seconds(50);
  await until(m, () => next().phase === Phase.Move);
  expect(next().side).toBe(1);
  expect(m.turnLeft.value).toBe(MINUTE);
});

it('asks the engine again until it answers', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  let left = 5;
  const weak = { ...ai, choose: async () => (left-- ? Promise.reject(new Error('Engine thread stopped')) : { moves: [{ action: 12 }] }) } as unknown as Ai;
  const m = new Match(sit(), { ...setup, clock: null, seats: [{ kind: 'ai', level: 1 }, { kind: 'human' }] }, weak);
  m.begin();
  await seconds(0.1);
  expect(m.table.actions).toEqual([]);
  expect(m.thinking.value).toBe(0);
  await seconds(20);
  expect(m.table.actions).toEqual([12]);
  expect(m.thinking.value).toBeNull();
});

it('hears an offer of a draw as soon as all stones are placed', async () => {
  const fair = { ...ai, analyse: async () => ({ moves: [0, 1].map((action) => ({ action, score: 0, depth: 1 })) }) } as unknown as Ai;
  const m = new Match(sit(), { ...setup, clock: null, seats: [{ kind: 'human' }, { kind: 'ai', level: 1 }] }, fair);
  m.begin();
  const turn = (phase: Phase) => m.table.view.value.phase === phase && m.table.view.value.side === 0;
  await until(m, () => turn(Phase.Place) && m.table.length.value > 9);
  expect(await m.offer()).toBe('early');
  // The exchange that comes next is not too early. There are no stones left to place.
  await until(m, () => turn(Phase.Press));
  expect(await m.offer()).toBe('yes');
  await m.settled;
  expect(m.result.value).toEqual({ winner: 2, how: 'agreed' });
});

it('does not count the time the page was away', async () => {
  const m = begin();
  await until(m, () => m.table.length.value === 4);
  await seconds(10);
  page.hidden = true;
  await seconds(300);
  page.hidden = false;
  expect(m.turnLeft.value / 1000).toBeCloseTo(50, 0);
  // Frozen: no tick for a while, and then the page is back at once.
  const later = performance.now() + 400_000;
  vi.spyOn(performance, 'now').mockImplementation(() => later);
  await seconds(0.1);
  vi.restoreAllMocks();
  expect(m.result.value).toBeNull();
  expect(m.turnLeft.value / 1000).toBeCloseTo(50, 0);
});

it('plays spatial taps through the same table, rejecting stale and out-of-range input', async () => {
  const { spatialMatch } = await import('../src/ui/spatial');
  const posts = vi.fn();
  window.spatialBoard = posts;
  const m = new Match(sit(), { ...setup, clock: null }, ai);
  m.begin();
  const stop = spatialMatch(m);
  try {
    await seconds(0.01);
    const first = posts.mock.lastCall![0];
    expect(first.cells).toHaveLength(25);
    expect(first.ready).toBe(true);
    window.spatialInput!(first.revision, 25);
    window.spatialInput!(first.revision, 0.25);
    expect(m.table.actions).toHaveLength(0);
    const old = window.spatialInput!;
    old(first.revision, first.available[0]);
    await seconds(0.1);
    const next = posts.mock.lastCall![0];
    expect(next.cells[first.available[0]]).toBe(1);
    expect(next.undo).toBe(true);
    window.spatialInput!(first.revision, next.available[0]);
    old(first.revision, next.available[0]);
    expect(m.table.actions).toHaveLength(1);
    window.spatialInput!(next.revision, -1);
    await seconds(0.1);
    expect(m.table.actions).toHaveLength(0);
    expect(posts.mock.lastCall![0].available).toEqual(first.available);
  } finally {
    stop?.();
    delete window.spatialBoard;
  }
  expect(window.spatialInput).toBeUndefined();
  expect(posts.mock.lastCall![0]).toBeNull();
});

it('keeps the clock visible for timed matches', async () => {
  const { spatialMatch } = await import('../src/ui/spatial');
  window.spatialBoard = vi.fn();
  expect(spatialMatch(begin())).toBeUndefined();
  expect(window.spatialBoard).not.toHaveBeenCalled();
  delete window.spatialBoard;
});

it('aims and confirms the last crossing of the fifteen-line board and invalidates an old hand on exit', async () => {
  const { spatialMatch } = await import('../src/ui/spatial');
  const posts = vi.fn();
  window.spatialBoard = posts;
  const rule = presetById('shiwufang')!;
  const m = new Match(sit(), { ...setup, ruleId: rule.id, rule: rule.engine, clock: null }, ai);
  m.begin();
  const stop = spatialMatch(m);
  try {
    await seconds(0.01);
    const press = () => window.spatialInput!(posts.mock.lastCall![0].revision, 224);
    press();
    await seconds(0.01);
    expect(posts.mock.lastCall![0].aimed).toBe(224);
    expect(m.table.actions).toHaveLength(0);
    press();
    await seconds(0.1);
    expect(posts.mock.lastCall![0].cells[224]).toBe(1);
    const old = window.spatialInput!;
    const revision = posts.mock.lastCall![0].revision;
    stop?.();
    old(revision, -1);
    expect(m.table.actions).toHaveLength(1);
  } finally {
    delete window.spatialBoard;
    m.close();
  }
});
