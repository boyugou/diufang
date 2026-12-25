import { effect } from '@preact/signals';
import { readFileSync } from 'node:fs';
import { beforeEach, expect, it } from 'vitest';
import type { Ai } from '../src/engine/ai';
import { END_FEW, END_STUCK, Engine, Phase, type Side } from '../src/engine/engine';
import { PRESETS, presetById, type RuleSpec } from '../src/engine/rules';
import { appraise, begin, buries, change, clear, current, draftOf, hands, Laying, lying, play, spare, unplayed } from '../src/game/laying';
import { isUnplayed, pack, read, replay, unpack, write, type Game } from '../src/game/notation';
import { choice, draft, type Draft } from '../src/game/store';
import { strewn } from '../src/game/table';
import type { Stage } from '../src/scene/stage';

const wasm = new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url)));
const e = new Engine(wasm);
const setOf = (id: string) => presetById(id)!;

/** A board where stones take their time until `land` is called, and which writes down what it is told. */
function sit() {
  const flying: (() => void)[] = [];
  const told: string[] = [];
  const land = () => flying.splice(0).forEach((f) => f());
  const stage = {
    near: false,
    time: { finish: land },
    play(events: { t: string }[]) {
      told.push(...events.map((e) => e.t));
      return new Promise<void>((done) => flying.push(done));
    },
    carry: (from: { side: Side } | { point: number }) => told.push('side' in from ? `hold ${from.side}` : `raise ${from.point}`),
    refuse: (p: number) => told.push(`no ${p}`),
    putBack: () => {},
    arrange: () => {},
    mark: () => {},
    aim: (p: number | null) => told.push(p === null ? 'let go' : `aim ${p}`),
  };
  const laying = new Laying(stage as unknown as Stage);
  laying.draw(0);
  return {
    laying,
    stage,
    told,
    async land() {
      land();
      await Promise.resolve();
    },
    /** What a finger does. */
    async tap(...points: number[]) {
      for (const p of points) {
        laying.press(p, true);
        laying.release(p);
        land();
        await Promise.resolve();
      }
    },
    /** What it does where lines are close together: whoever only taps has not seen which point it was. Says whether another tap has to mean it. */
    brief(p: number) {
      laying.press(p, true);
      const again = laying.release(p, false);
      land();
      return again;
    },
  };
}
const at = (...points: number[]) => points.map((p) => current.value.cells[p]);
/** five by five points with a stone of the first side on one of them */
const at0 = (p: number) => Array.from({ length: 25 }, (_, q) => +(q === p));

beforeEach(() => {
  draft.value = null;
  choice.value = { ...choice.value, ruleId: 'wufang' };
});

it('begins with an empty board for the rules played last', () => {
  expect(current.value).toMatchObject({ ruleId: 'wufang', side: 0, placing: false });
  expect(current.value.cells).toEqual(Array(25).fill(0));
  choice.value = { ...choice.value, ruleId: 'own' };
  expect(current.value.ruleId).toBeNull();
  expect(current.value.rule).toBe(choice.value.own);
});

it('puts a stone where the finger says, and takes it away when it says so again', async () => {
  const { laying, tap, told } = sit();
  await tap(3, 4);
  laying.pick(1);
  await tap(4, 5, 6, 6);
  expect(at(3, 4, 5, 6)).toEqual([1, 2, 2, 0]);
  laying.pick('away');
  await tap(3, 7);
  expect(at(3, 7)).toEqual([0, 0]);
  expect(told.filter((t) => !t.startsWith('hold') && !t.startsWith('raise'))).toEqual(['place', 'place', 'back', 'place', 'place', 'place', 'back', 'back', 'no 7']);
});

it('moves the one stone that a hand has moved, and lays everything anew only for what came from elsewhere', async () => {
  draft.value = { ...current.value, ruleId: 'qifang', rule: setOf('qifang').engine, cells: Array<number>(49).fill(0), placing: true };
  const { laying, tap, told } = sit();
  // The page asks as soon as anything has changed. A stone that is on its way must not be sent there once more.
  const stands: boolean[] = [];
  const stop = effect(() => void (current.value && stands.push(laying.stands)));
  await tap(3, 3, 3);
  laying.pick('dead');
  await tap(3, 4);
  laying.pick(0);
  await tap(3);
  laying.turn(1);
  laying.hold(0, 5);
  expect(told.filter((t) => ['place', 'back', 'bury'].includes(t))).toEqual(['place', 'back', 'place', 'bury', 'place', 'bury']);
  expect(stands).toEqual(Array(9).fill(true));
  clear();
  expect(stands.pop()).toBe(false);
  stop();
});

it('shows what a press would do where the hand is, also after the board has changed under it', () => {
  const { laying, told, stage } = sit();
  let marks: string[] = [];
  Object.assign(stage, { mark: (all: { kind: string; p: number }[]) => (marks = all.map((m) => m.kind + m.p)) });
  // What another window does
  const elsewhere = (d: Partial<Draft>) => {
    draft.value = { ...current.value, ...d };
    told.length = 0;
    laying.draw(0.6);
  };
  laying.hover(3);
  elsewhere({ cells: at0(1) });
  expect([marks, told]).toEqual([['land3'], ['hold 0']]);
  elsewhere({ cells: at0(3) });
  expect([marks, told]).toEqual([['red3'], ['raise 3']]);
  // With other rules the point of this number is somewhere else.
  const { engine: rule } = setOf('qifang');
  laying.cursor.value = 3;
  elsewhere({ ruleId: 'qifang', rule, cells: Array<number>(49).fill(0) });
  expect([marks, told, laying.cursor.value]).toEqual([[], [], null]);
  laying.hover(8);
  expect(marks).toEqual(['land8']);
  // Nor is anything left of what waited for another tap.
  laying.press(9, true);
  laying.release(9, false);
  expect(marks).toEqual(['aim9']);
  elsewhere({ cells: Array<number>(49).fill(0) });
  expect([marks, told]).toEqual([[], ['let go']]);
});

it('takes two presses of a hand that trembles for one', async () => {
  const { laying, tap, land } = sit();
  for (let i = 0; i < 2; i++) {
    laying.press(3, true);
    laying.release(3);
  }
  expect(at(3)).toEqual([1]);
  await land();
  await tap(3);
  expect(at(3)).toEqual([0]);
});

it('does not lift the stone that a mouse has just put down', async () => {
  const { laying, land, told } = sit();
  laying.hover(3);
  laying.press(3);
  laying.release(3);
  await land();
  expect(told).toEqual(['hold 0', 'hold 0', 'place']);
  laying.hover(4);
  laying.hover(3);
  expect(told.slice(3)).toEqual(['hold 0', 'raise 3']);
});

it('waits for another tap where a finger covers more than one point', () => {
  const { laying, brief, told } = sit();
  expect(brief(7)).toBe(true);
  expect([laying.aimed.value, laying.wish.value, ...at(7)]).toEqual([7, 'put', 0]);
  // Somewhere else it aims anew, and there it is meant.
  expect(brief(8)).toBe(true);
  expect(laying.aimed.value).toBe(8);
  expect(brief(8)).toBe(false);
  expect([laying.aimed.value, ...at(7, 8)]).toEqual([null, 0, 1]);
  // Beside the board it lets go.
  brief(12);
  expect(brief(-1)).toBe(false);
  expect([laying.aimed.value, ...at(12)]).toEqual([null, 0]);
  expect(told.filter((x) => /^(aim|let|place)/.test(x))).toEqual(['aim 7', 'aim 8', 'let go', 'place', 'aim 12', 'let go']);
  // A finger that has rested there long enough has seen where it is.
  laying.press(12, true);
  expect(laying.release(12, true)).toBe(false);
  expect(at(12)).toEqual([1]);
});

it('knows what is meant beside what waits for another tap', async () => {
  const { laying, brief, tap } = sit();
  await tap(24);
  laying.pick(1);
  await tap(6);
  laying.pick(0);
  // The stone of the other side is not what another tap is after, but another empty point may be, or a stone of one's own.
  brief(7);
  expect(laying.pull(7)).toBeGreaterThan(laying.pull(8));
  expect([6, 8, 24].map((p) => laying.pull(p))).toEqual([0, 1, 1]);
  brief(6);
  expect(at(6, 7)).toEqual([2, 1]);
  await Promise.resolve();
  // Whoever has just put a stone down can take it away again, also where another point has been aimed at by mistake.
  brief(8);
  expect(brief(7)).toBe(true);
  expect([laying.aimed.value, laying.wish.value]).toEqual([7, 'away']);
  laying.letGo();
  // Farther away it is the same.
  brief(12);
  expect(brief(24)).toBe(true);
  expect(laying.wish.value).toBe('away');
  brief(24);
  expect(at(12, 24)).toEqual([0, 0]);
  // A stone that lies alone is taken away at once, for nothing else can be meant.
  await tap(24);
  laying.pick('away');
  expect(brief(24)).toBe(false);
  expect(at(24)).toEqual([0]);
  expect(brief(6)).toBe(true);
  expect(at(6)).toEqual([2]);
  expect(brief(20)).toBe(false);
});

it('means or leaves what it has aimed at, by what is pressed beside the board', () => {
  const { laying, brief } = sit();
  brief(7);
  laying.mean();
  expect([laying.aimed.value, ...at(7)]).toEqual([null, 1]);
  laying.mean();
  expect(at(7)).toEqual([1]);
  brief(8);
  laying.pick(1);
  expect([laying.aimed.value, ...at(8)]).toEqual([null, 0]);
  brief(8);
  laying.key('up');
  expect([laying.aimed.value, ...at(8)]).toEqual([null, 0]);
  brief(8);
  laying.draw(0);
  expect([laying.aimed.value, ...at(8)]).toEqual([null, 0]);
});

it('leaves what hangs over the board there when two fingers come closer to it', () => {
  const { laying, brief, told } = sit();
  // The first of them may have begun to play before the second one came.
  const pinch = (p: number) => {
    laying.press(p, true);
    laying.drag(-1);
    laying.cancel(true);
  };
  pinch(12);
  expect([laying.aimed.value, ...at(12)]).toEqual([null, 0]);
  brief(7);
  told.length = 0;
  pinch(12);
  expect([laying.aimed.value, laying.wish.value, ...at(7, 12)]).toEqual([7, 'put', 0, 0]);
  expect(told).toEqual(['hold 0', 'hold 0']);
  expect(laying.release(7, false)).toBe(false);
  expect(brief(7)).toBe(false);
  expect(at(7, 12)).toEqual([1, 0]);
  // A finger that the system has taken away meant nothing at all.
  brief(12);
  laying.press(12, true);
  laying.cancel();
  expect([laying.aimed.value, ...at(12)]).toEqual([null, 0]);
});

it('knows live stones from dead ones where the rules leave those lying', async () => {
  const { laying, tap } = sit();
  change({ placing: true });
  expect(buries(current.value)).toBe(true);
  await tap(0, 1);
  laying.pick('dead');
  await tap(0, 7, 8);
  // Two stones of the first lie there already, so the next two belong to the second.
  expect(at(0, 1, 7, 8)).toEqual([3, 1, 4, 4]);
  await tap(8);
  laying.pick(1);
  await tap(0, 7);
  expect(at(0, 7, 8)).toEqual([2, 2, 0]);
  laying.pick(0);
  await tap(0);
  laying.pick('dead');
  await tap(0);
  // Once all stones are placed nothing dead is on the board. It is there again if that was a slip.
  change({ placing: false });
  expect(laying.tool.value).toBe(0);
  expect(lying(current.value).slice(0, 2)).toEqual([0, 1]);
  change({ placing: true });
  expect(lying(current.value).slice(0, 2)).toEqual([3, 1]);
});

it('has no more stones than the rules give', async () => {
  const { laying, tap, told } = sit();
  const [n] = current.value.rule.hand;
  await tap(...Array.from({ length: n + 1 }, (_, p) => p));
  expect(spare(current.value)).toEqual([0, current.value.rule.hand[1]]);
  expect(laying.out.value).toBe(0);
  expect(told[told.length - 1]).toBe(`no ${n}`);
  await tap(0);
  expect(laying.out.value).toBeNull();
});

it('keeps the stones for rules with a board of the same size, and begins again for another', async () => {
  const { laying, tap } = sit();
  await tap(0, 1);
  const own: RuleSpec = { ...current.value.rule, slide: 1 };
  play(null, own);
  expect(current.value).toMatchObject({ ruleId: null, rule: own });
  expect(at(0, 1, 2)).toEqual([1, 1, 0]);
  laying.turn(1);
  const other = setOf('qifang');
  play(other.id, other.engine);
  expect(current.value.cells).toEqual(Array(other.engine.cols * other.engine.rows).fill(0));
  expect(current.value.side).toBe(1);
});

it('clears the board and has everything back if that was a slip', async () => {
  const { tap } = sit();
  await tap(0, 1);
  const before = draft.value;
  const back = clear()!;
  expect(current.value.cells.some(Boolean)).toBe(false);
  back();
  expect(draft.value).toEqual(before);
});

it('works out what both still hold where stones are lifted at once', async () => {
  const { engine, id } = setOf('qiafang');
  const { laying, tap } = sit();
  play(id, engine);
  change({ placing: true });
  const [a, b] = engine.hand;
  expect(hands(current.value)).toEqual([a, b]);
  await tap(0, 1, 2);
  // Three were placed by either side, and the first has taken those of the second.
  expect(hands(current.value)).toEqual([a - 3, b - 3]);
  laying.pick(1);
  await tap(10, 11, 12, 13);
  laying.turn(1);
  expect(hands(current.value)).toEqual([a - 5, b - 4]);
  laying.hold(0, 2);
  expect(hands(current.value)).toEqual([2, b - 4]);
  await tap(14);
  expect(hands(current.value)).toEqual([2, b - 5]);
  expect(spare(current.value)).toEqual([a - 3, b - 5]);
  change({ placing: false });
  expect(hands(current.value)).toEqual([0, 0]);
});

it('says why no game can go on, and about whom', async () => {
  const { laying, tap } = sit();
  expect(begin(e, current.value)).toEqual({ why: 'bare', side: 0 });
  await tap(0, 1, 2, 3, 4);
  laying.pick(1);
  await tap(10, 11);
  expect(begin(e, current.value)).toEqual({ why: 'few', side: 1 });
  change({ placing: true });
  expect(begin(e, current.value)).toBeNull();
  expect(e.view()).toMatchObject({ phase: Phase.Place, side: 0, stones: [5, 2] });
});

it('gives back what was laid out, after a trip through a link', () => {
  let seed = 7;
  const rnd = (n: number) => ((seed = (seed * 48271) % 2147483647) >> 8) % n;
  let good = 0;
  for (const { id, engine: rule } of PRESETS)
    for (let k = 0; k < 40; k++) {
      const placing = k % 2 > 0;
      const cells = Array.from({ length: rule.cols * rule.rows }, () => [0, 1, 2, rnd(2) + 1, placing && rule.placeMode === 2 ? 3 + rnd(2) : 0][rnd(5)]);
      const d: Draft = { ruleId: id, rule, cells, side: rnd(2) as Side, placing, gone: null };
      if (begin(e, d)) continue;
      good++;
      const start = e.save();
      const g = unpack(e, pack(e, unplayed(d, start)));
      expect(isUnplayed(g)).toBe(true);
      expect(g).toMatchObject({ setup: { ruleId: id }, start: [...start], actions: [] });

      const again = draftOf(g.setup, start);
      expect(again.placing).toBe(e.view().phase === Phase.Place);
      expect(lying(again).map((c) => Math.min(c, 3))).toEqual(lying(d).map((c) => Math.min(c, 3)));
      expect(begin(e, again), `${id} ${k}`).toBeNull();
      expect([...e.save()]).toEqual([...start]);
      // A game can begin there, and is read as it was written.
      const actions: number[] = [];
      for (let legal = e.actions(); legal.length && actions.length < 40; legal = e.actions()) {
        actions.push(legal[rnd(legal.length)]);
        e.apply(actions[actions.length - 1]);
      }
      const v = e.view();
      const played = { ...g, actions, result: v.phase === Phase.Over ? { winner: v.winner as Side | 2, how: v.end === END_FEW ? 'few' : v.end === END_STUCK ? 'stuck' : 'quiet' } : g.result } satisfies Game;
      expect(replay(e, played)).toHaveLength(actions.length);
      expect(unpack(e, pack(e, played)), `${id} ${k}`).toEqual(played);
      expect(read(e, write(e, played, k % 3 ? 'zh' : 'en')), `${id} ${k}`).toEqual(played);
    }
  expect(good).toBeGreaterThan(100);
});

it('asks the machine about the first position that leaves a choice', async () => {
  const { id, engine: rule } = setOf('wufang');
  const lay = (drawn: string, side: Side) => {
    const cells = [...drawn.replace(/ /g, '')].map((c) => '.ab'.indexOf(c));
    e.setRule(rule);
    expect(e.lay(cells, [0, 0], side)).toBeNull();
    return unplayed({ ruleId: id, rule }, e.save());
  };
  const asked: number[] = [];
  const ai = {
    setRule: async () => {},
    analyse: async (g: { start: Uint8Array; actions: number[] }) => {
      asked.push(g.actions.length);
      replay(e, { setup: { ruleId: id, rule, seats: [{ kind: 'human' }, { kind: 'human' }], clock: null }, start: [...g.start], actions: g.actions });
      const moves = e.actions().map((action, i) => ({ action, score: 300 - i, depth: 9 }));
      return { moves, line: [moves[0].action] };
    },
  } as unknown as Ai;
  const o = { ms: 1, signal: new AbortController().signal };

  const free = lay('aa... aa... ..... ..bb. ..bb.', 1);
  const [best] = e.actions();
  const t = await appraise(e, ai, free, o);
  expect([asked, t.action]).toEqual([[0], best]);
  // It is good for the second side, who is to move.
  expect(t.first).toBeLessThan(0.5);

  // The first side has a single move, and only then can the second one choose.
  asked.length = 0;
  const forced = lay('.abaa bbaaa bbbaa bbbaa bbbaa', 0);
  const only = e.actions();
  expect(only).toHaveLength(1);
  const told = await appraise(e, ai, forced, o);
  expect([asked, told.action]).toEqual([[0, 1], only[0]]);
  expect(told.first).toBeLessThan(0.5);
});

it('shares dead stones out by what each side is short of', () => {
  const rule = setOf('wufang').engine;
  const [a, b] = rule.hand;
  const view = { cells: Uint8Array.from([1, 3, 3, 3, 2, 2]), hand: [a - 2, b - 4] as [number, number], stones: [1, 2] as [number, number] };
  expect(strewn(rule, view)).toEqual({ cells: [1, 3, 4, 4, 2, 2], hand: view.hand, lost: [0, 0] });
  // After placing, whatever is missing has been taken.
  expect(strewn(rule, { ...view, cells: Uint8Array.from([1, 2, 2]), hand: [0, 0] })).toEqual({ cells: [1, 2, 2], hand: [0, 0], lost: [a - 1, b - 2] });
});

it('has the other position back after another one took its place', async () => {
  const { tap } = sit();
  await tap(0);
  const mine = draft.value!;
  expect(change({ side: 1 })).toBeNull();
  expect(change(mine)).toBeNull();
  const back = change({ cells: mine.cells.map((_, p) => (p === 3 ? 2 : 0)) })!;
  expect(at(0, 3)).toEqual([0, 2]);
  back();
  expect(draft.value).toEqual(mine);
  // Nothing is lost with an empty board.
  clear();
  expect(change(mine)).toBeNull();
});
