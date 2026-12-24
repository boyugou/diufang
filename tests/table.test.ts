import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Engine, fromOf, kindOf, MOVE, Phase, PLACE, TAKE, toOf } from '../src/engine/engine';
import { presetById } from '../src/engine/rules';
import { Table } from '../src/game/table';
import type { Stage } from '../src/scene/stage';

const wasm = new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url)));
const wufang = presetById('wufang')!.engine;

/** A board on which a stone takes its time: it lies only once `land` is called. */
function sit() {
  let land = () => {};
  const nothing = () => {};
  const stage = {
    near: false,
    time: { finish: nothing, wait: async () => {} },
    layout: { point: () => ({ distanceTo: () => 0 }) },
    play: () => new Promise<void>((done) => (land = done)),
    arrange: nothing,
    mark: nothing,
    untie: nothing,
    carry: nothing,
    putBack: nothing,
    refuse: nothing,
    hop: nothing,
  } as unknown as Stage;
  const table = new Table(stage, new Engine(wasm));
  return {
    table,
    async land() {
      land();
      for (let i = 0; i < 5; i++) await Promise.resolve();
    },
    /** What a mouse or a finger does on a point. */
    tap(p: number, up = p) {
      table.press(p);
      table.release(up);
    },
  };
}
const places = (t: Table) => t.actions.map(toOf);

it('forgets none of the stones that two quick players put down on one device', async () => {
  const { table, tap, land } = sit();
  table.open(wufang);
  table.hands.value = 'both';
  tap(0);
  tap(6);
  tap(6);
  tap(12);
  expect(places(table)).toEqual([0]);
  await land();
  expect(places(table)).toEqual([0, 6]);
  tap(18);
  await land();
  await land();
  expect(places(table)).toEqual([0, 6, 12, 18]);
});

it('takes a quick press on the point that the machine has just emptied', async () => {
  const { table, tap, land } = sit();
  const rule = presetById('qiafang')!.engine;
  // Some game in which the other side has just taken a stone, and one may place where it lay.
  const e = new Engine(wasm);
  const found = (() => {
    for (let k = 1; k < 500; k++) {
      e.setRule(rule);
      const actions: number[] = [];
      for (let v = e.view(); v.phase === Phase.Place; v = e.view()) {
        const legal = e.actions();
        const a = legal[(actions.length * 7 + k * 13) % legal.length];
        e.apply(a);
        const now = e.view();
        if (kindOf(a) === TAKE && v.side === 1 && now.side === 0 && now.phase === Phase.Place && e.actions().includes(PLACE | toOf(a))) return { actions, taken: a };
        actions.push(a);
      }
    }
  })()!;
  table.open(rule, { actions: found.actions });
  table.hands.value = 0;
  void table.act(found.taken);
  tap(toOf(found.taken));
  await land();
  expect(table.actions.slice(found.actions.length)).toEqual([found.taken, PLACE | toOf(found.taken)]);
});

it('takes up a stone and moves it while the answer is still on its way', async () => {
  const { table, tap, land } = sit();
  // Any game that has come to the moving will do.
  const e = new Engine(wasm);
  e.setRule(wufang);
  const actions: number[] = [];
  const play = (a: number) => (actions.push(a), e.apply(a));
  while (e.view().phase !== Phase.Move || e.view().side !== 1) play(e.actions()[0]);
  const answer = e.actions()[0];
  table.open(wufang, { actions });
  table.hands.value = 0;
  void table.act(answer);
  const mine = table.options.find((a) => kindOf(a) === MOVE && toOf(a) !== fromOf(answer) && fromOf(a) !== toOf(answer))!;
  tap(fromOf(mine));
  tap(toOf(mine));
  expect(table.actions).toEqual([...actions, answer]);
  await land();
  expect(table.actions).toEqual([...actions, answer, mine]);
});

it('plays one stone for one side, however often somebody presses in the meantime', async () => {
  const { table, tap, land } = sit();
  table.open(wufang);
  table.hands.value = 0;
  // What a match does: after a turn the board belongs to the other side.
  table.onChoose = (a) => {
    void table.act(a);
    table.hands.value = 'none';
  };
  void table.act(PLACE | 24);
  table.hands.value = 1;
  tap(0);
  tap(1);
  tap(2);
  await land();
  await land();
  expect(places(table)).toEqual([24, 0]);
  table.hands.value = 0;
  await land();
  expect(places(table)).toEqual([24, 0]);
});

it('leaves out a press that was broken off, and keeps those before it', async () => {
  const { table, tap, land } = sit();
  table.open(wufang);
  table.hands.value = 'both';
  tap(0);
  tap(6);
  table.press(12);
  table.cancel();
  await land();
  await land();
  expect(places(table)).toEqual([0, 6]);
});
