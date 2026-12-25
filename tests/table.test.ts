import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Engine, fromOf, kindOf, MOVE, Phase, PLACE, TAKE, toOf } from '../src/engine/engine';
import { presetById } from '../src/engine/rules';
import { Table } from '../src/game/table';
import type { Mark } from '../src/scene/marks';
import type { Stage } from '../src/scene/stage';

const wasm = new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url)));
const wufang = presetById('wufang')!.engine;

/** A board on which a stone takes its time: it lies only once `land` is called. */
function sit() {
  let land = () => {};
  const nothing = () => {};
  const done = Object.assign([] as string[], { back: 0, marks: [] as Mark[] });
  const stage = {
    near: false,
    time: { finish: nothing, wait: async () => {} },
    layout: { point: () => ({ distanceTo: () => 0 }) },
    play: () => new Promise<void>((done) => (land = done)),
    arrange: nothing,
    mark: (marks: Mark[]) => void (done.marks = marks),
    untie: nothing,
    carry: nothing,
    whole: nothing,
    putBack: () => void (done.back = done.length),
    refuse: nothing,
    hop: nothing,
    aim: (p: number | null) => void done.push(`aim ${p}`),
  };
  const table = new Table(stage as unknown as Stage, new Engine(wasm));
  return {
    table,
    /** what the stage was told to aim at, after how much of that a stone was last put back, and what is marked */
    done,
    async land() {
      land();
      for (let i = 0; i < 5; i++) await Promise.resolve();
    },
    /** What a mouse or a finger does on a point. */
    tap(p: number, up = p) {
      table.press(p);
      table.release(up);
    },
    /** What a finger does where points are so close together that nobody can see which one it is on. */
    dab(p: number) {
      table.press(p, true);
      return table.release(p, false);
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

describe('a quick tap where points are close together', () => {
  const large = presetById('shiwufang')!.engine;
  /** A game on the large board that has come so far. */
  const game = (until: (v: ReturnType<Engine['view']>) => boolean) => {
    const e = new Engine(wasm);
    e.setRule(large);
    const actions: number[] = [];
    for (let k = 1; !until(e.view()); k = (k * 16807) % 2147483647) {
      const legal = e.actions();
      actions.push(legal[k % legal.length]);
      e.apply(actions[actions.length - 1]);
    }
    return actions;
  };
  const placing = game((v) => v.placed > 40 && !v.pending && v.phase === Phase.Place);
  const begin = (actions = placing, rule = large) => {
    const at = sit();
    at.table.open(rule, { actions });
    at.table.hands.value = 'both';
    at.table.onChoose = (a) => {
      at.done.push(`play ${a}`);
      void at.table.act(a);
    };
    at.done.length = 0;
    return { ...at, start: at.table.actions.length };
  };
  const beside = (p: number) => [p % 15 ? p - 1 : -1, p % 15 < 14 ? p + 1 : -1, p - 15, p + 15].filter((q) => q >= 0 && q < 225);

  it('only aims, and another one means it', () => {
    const { table, dab, done } = begin();
    const p = toOf(table.options[9]);
    expect(dab(p)).toBe(true);
    expect([table.aimed.value, table.actions.length, ...done]).toEqual([p, placing.length, `aim ${p}`]);
    expect(dab(p)).toBe(false);
    expect([table.aimed.value, ...done]).toEqual([null, `aim ${p}`, 'aim null', `play ${PLACE | p}`]);
  });

  it('is meant by one beside it, unless the stone could go there as well', () => {
    const { table, dab, done } = begin();
    const free = table.options.map(toOf);
    const p = free.find((q) => beside(q).some((n) => free.includes(n)) && beside(q).some((n) => !free.includes(n)))!;
    dab(p);
    const other = beside(p).find((n) => free.includes(n))!;
    dab(other);
    expect(table.aimed.value).toBe(other);
    dab(p);
    dab(beside(p).find((n) => !free.includes(n))!);
    expect(done[done.length - 1]).toBe(`play ${PLACE | p}`);
  });

  it('goes back, or gives way to another stone, when one of these is tapped right beside it', () => {
    const { table, dab, done } = begin(game((v) => v.phase === Phase.Move && !v.pending && v.cells.filter((c) => !c).length > 20));
    const steps = table.options.map((a) => [fromOf(a), toOf(a)]);
    const goes = (a: number, b: number) => steps.some(([x, y]) => x === a && y === b);
    const near = steps.filter(([a, b]) => beside(b).includes(a) && beside(b).some((q) => goes(a, q)));
    const [from, to, other] = near.map(([a, b]) => [a, b, beside(b).find((q) => q !== a && steps.some(([x]) => x === q))!]).find((x) => x[2] !== undefined)!;
    const hang = () => {
      dab(from);
      dab(to);
      expect([table.aimed.value, table.picked.value]).toEqual([to, from]);
    };
    hang();
    dab(from);
    expect([table.aimed.value, table.picked.value]).toEqual([null, null]);
    hang();
    dab(other);
    expect([table.aimed.value, table.picked.value]).toEqual([null, other]);
    expect(done.filter((d) => d.startsWith('play'))).toEqual([]);
    // A finger that misses the point by one otherwise means the stone that hangs there.
    table.cancel();
    hang();
    dab(beside(to).find((q) => q !== from && !goes(from, q) && !steps.some(([x]) => x === q))!);
    expect(done.filter((d) => d.startsWith('play')).length).toBe(1);
  });

  it('is let go of beside the board, by Escape, by a hint, and when the turn is over', () => {
    const { table, dab, done } = begin();
    const p = toOf(table.options[9]);
    const ways: (() => void)[] = [
      () => dab(-1),
      () => table.key('cancel'),
      () => table.cancel(),
      () => {
        table.extra.value = [{ kind: 'hint', p: 3 }];
        table.refresh();
      },
      () => {
        table.hands.value = 'none';
        table.refresh();
      },
    ];
    for (const way of ways) {
      dab(p);
      expect(table.aimed.value).toBe(p);
      way();
      expect(table.aimed.value).toBe(null);
      expect([done[done.length - 1], done.back]).toEqual(['aim null', done.length]);
    }
    expect(table.actions).toEqual(placing);
    // While the hint is still there one may aim as before.
    table.hands.value = 'both';
    dab(p);
    table.refresh();
    expect(table.aimed.value).toBe(p);
    table.rewind(20);
    expect(table.aimed.value).toBe(null);
  });

  it('is still there after two fingers have come closer to the board, and so is a chosen stone', () => {
    const { table, dab, done } = begin();
    const [other, p] = [3, 9].map((i) => toOf(table.options[i]));
    // The first of them may have begun to play before the second one came.
    const pinch = (t: Table, q: number) => {
      t.press(q, true);
      t.drag(-1);
      t.cancel(true);
    };
    pinch(table, other);
    expect([table.aimed.value, table.actions.length]).toEqual([null, placing.length]);
    dab(p);
    pinch(table, other);
    expect(table.aimed.value).toBe(p);
    table.mean();
    expect(done[done.length - 1]).toBe(`play ${PLACE | p}`);

    const moving = begin(game((v) => v.phase === Phase.Move && !v.pending)).table;
    const [from, second] = [...new Set(moving.options.map(fromOf))];
    pinch(moving, from);
    expect(moving.picked.value).toBe(null);
    moving.press(from, true);
    moving.release(from);
    pinch(moving, second);
    expect(moving.picked.value).toBe(from);
    moving.press(second, true);
    moving.cancel();
    expect(moving.picked.value).toBe(null);
  });

  it('is enough where only one point can be chosen, or for a stone that goes a step', () => {
    const first = begin([], presetById('qifang')!.engine);
    first.dab(24);
    expect([...first.done]).toEqual([`play ${PLACE | 24}`]);
    const moving = begin(game((v) => v.phase === Phase.Move && !v.pending));
    const a = moving.table.options[0];
    // The next tap may be right beside this one, and yet it is not the second on the same stone.
    expect([moving.dab(fromOf(a)), moving.dab(toOf(a))]).toEqual([false, false]);
    expect(moving.done[moving.done.length - 1]).toBe(`play ${a}`);
  });

  it('rings a stone that is to be taken, and the next one takes it', () => {
    const { table, dab, done } = begin(game((v) => v.placed > 20 && v.pending > 0));
    const p = toOf(table.options[2]);
    dab(p);
    expect([...done]).toEqual([`aim ${p}`]);
    dab(p);
    expect(done[done.length - 1]).toBe(`play ${table.actions[table.actions.length - 1]}`);
    expect(kindOf(table.actions[table.actions.length - 1])).toBe(TAKE);
  });

  it('counts while the last stone is on its way, and twice is twice', async () => {
    for (const twice of [false, true]) {
      const { table, dab, land, start } = begin();
      const [a, b] = table.options;
      void table.act(a);
      dab(toOf(b));
      if (twice) dab(toOf(b));
      await land();
      expect([table.actions.length - start, table.aimed.value]).toEqual(twice ? [2, null] : [1, toOf(b)]);
    }
  });

  it('can be meant by the words that ask for it', () => {
    const { table, dab, done } = begin();
    const p = toOf(table.options[9]);
    table.mean();
    dab(p);
    table.mean();
    table.mean();
    expect(done.filter((s) => s.startsWith('play'))).toEqual([`play ${PLACE | p}`]);
  });
});

it.each(['wufang', 'shiwufang'])('shows where the last stone came from and what was taken, until the next one moves: %s', async (id) => {
  const { table, done, land } = sit();
  const rule = presetById(id)!.engine;
  // Games in which anything is played, until in one of them somebody has moved and then taken something.
  const e = new Engine(wasm);
  e.setRule(rule);
  let actions: number[] = [];
  for (let k = 1, found = false; !found; k = (k * 16807) % 2147483647) {
    const legal = e.actions();
    if (!legal.length) {
      e.reset();
      actions = [];
      continue;
    }
    const { side, phase } = e.view();
    const a = legal[k % legal.length];
    e.apply(a);
    actions.push(a);
    const v = e.view();
    found = kindOf(a) === TAKE && phase === Phase.Move && v.phase === Phase.Move && !v.pending && v.side !== side;
  }
  const n = actions.length;
  let i = n - 1;
  const taken: number[] = [];
  for (; kindOf(actions[i]) === TAKE; i--) taken.unshift(toOf(actions[i]));
  const sorts = () => done.marks.map((m) => `${m.kind} ${m.p}`).sort();
  const all = [`last ${toOf(actions[i])}`, `left ${fromOf(actions[i])}`, ...taken.map((p) => `gone ${p}`)].sort();

  table.open(rule, { actions });
  table.refresh();
  expect(sorts()).toEqual(all);
  // In a review it is the same, and one step back nothing has been taken yet.
  void table.show(n - 1);
  expect(sorts().filter((s) => s.startsWith('gone'))).toEqual([]);
  void table.show(n);
  await land();
  expect(sorts()).toEqual(all);
  table.hands.value = 'both';
  void table.act(table.options[0]);
  await land();
  const [a] = table.actions.slice(-1);
  expect(sorts()).toEqual([`last ${toOf(a)}`, `left ${fromOf(a)}`]);
});
