import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { presetById } from '../src/engine/rules';
import { settings } from '../src/game/store';
import type { BoardSpec } from '../src/scene/types';

/** What the stage was told to draw and to lay out, and in how many seconds. */
const told = vi.hoisted(() => ({ board: [] as [string, number][], stones: [] as number[] }));
vi.mock('../src/scene/stage', () => ({
  Stage: class {
    near = false;
    time = { finish() {}, wait: async () => {} };
    layout = { point: () => ({ distanceTo: () => 0 }) };
    play = async () => {};
    setBoard = (b: BoardSpec | null, draw = 0) => void told.board.push([b ? `${b.cols}x${b.rows}` : 'none', draw]);
    arrange = (_: unknown, seconds = 0) => void told.stones.push(seconds);
    constructor() {
      for (const f of ['aim', 'mark', 'untie', 'carry', 'putBack', 'refuse', 'hop', 'whole', 'setNames', 'setNear']) Object.assign(this, { [f]: () => {} });
    }
  },
}));
vi.mock('../src/game/wasm', () => ({ rulesModule: async () => new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url))) }));
vi.mock('../src/ui/toast', () => ({ toast() {} }));
const never = () => new Promise(() => {});
vi.mock('../src/engine/ai', () => ({ createAi: () => ({ setRule: async () => {}, setEffort() {}, analyse: never, choose: never }) }));

const world = await import('../src/game/world');
const { match, shown, startIdle, takeBoard } = world;
const nobody = { addEventListener() {}, removeEventListener() {} };

beforeAll(async () => {
  vi.stubGlobal('window', Object.assign(globalThis, nobody));
  vi.stubGlobal('document', { hidden: false, ...nobody });
  settings.value = { ...settings.value, still: false, season: false };
  await world.boot({} as HTMLElement);
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'] });
  takeBoard();
  told.board = [];
  told.stones = [];
});
afterEach(() => vi.useRealTimers());

const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000);
/** Plays the game that lies there to its end. */
async function toTheEnd() {
  const m = match.value!;
  let k = 5;
  for (let i = 0; i < 2000 && !m.result.value; i++) {
    const all = world.table.options;
    if (!all.length) break;
    m.play(all[(k = (k * 16807) % 2147483647) % all.length]);
    await m.settled;
    await Promise.resolve();
  }
  expect(m.result.value).not.toBeNull();
  return m;
}

it('is there at once with the first picture', () => {
  shown.value = false;
  startIdle();
  expect(match.value?.idle).toBe(true);
  expect(told).toEqual({ board: [['7x7', 0]], stones: [0] });
  startIdle();
  expect(told.stones).toHaveLength(1);
});

it('is followed by another game once it is over and its end has been seen', async () => {
  shown.value = true;
  startIdle();
  const m = await toTheEnd();
  await seconds(3);
  expect(match.value).toBe(m);
  await seconds(6);
  expect(match.value).not.toBe(m);
  expect([match.value?.idle, match.value?.result.value, world.table.at.value]).toEqual([true, null, 0]);
  const second = await toTheEnd();
  // Whoever comes back to the title page before that need not wait for it.
  startIdle();
  expect(match.value).not.toBe(second);
  const third = match.value;
  await seconds(20);
  expect(match.value).toBe(third);
});

it('begins none after another page has taken the board', async () => {
  startIdle();
  await toTheEnd();
  takeBoard();
  await seconds(20);
  expect(match.value).toBeNull();
});

it('comes back by hand, not in one cut, where another board has lain', () => {
  shown.value = true;
  world.lay(presetById('wufang')!.engine);
  world.table.open(presetById('wufang')!.engine);
  told.board = [];
  told.stones = [];
  startIdle();
  expect(told.board[0][0]).toBe('7x7');
  expect(told.board[0][1]).toBeGreaterThan(0.5);
  expect(told.stones[0]).toBeGreaterThan(0.3);
});
