import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Engine, kindOf, makePosition, mkMove, Phase, PLACE, TAKE, toOf, type Side } from '../src/engine/engine';
import { presetById, PRESETS } from '../src/engine/rules';
import { why } from '../src/game/why';

const wasm = new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url)));
const e = new Engine(wasm);
const wufang = presetById('wufang')!.engine;

/** Sets up a board from its rows, of 5 by 5 unless other rules are asked for: 1 and 2 for the stones, a dot for an open point. */
function lay(rows: string, o: { side?: Side; phase?: Phase; pending?: number }, rule = wufang) {
  const cells = [...rows.replace(/\s/g, '')].map((c) => (c === '.' ? 0 : +c));
  const n = [1, 2].map((s) => cells.filter((c) => c === s).length);
  const placing = (o.phase ?? Phase.Place) === Phase.Place;
  e.setRule(rule);
  e.load(makePosition(cells, { side: 0, phase: Phase.Place, ...o, placed: placing ? n[0] + n[1] : cells.length, hand: placing ? rule.hand.map((h, s) => h - n[s]) as [number, number] : [0, 0] }));
}
const at = (row: number, col: number, cols = 5) => row * cols + col;

describe('what speaks for a move', () => {
  test('completing a square', () => {
    lay('11... 1.... ..... ...22 .....', {});
    expect(why(e, PLACE | at(1, 1))).toMatchObject({ t: 'makes', takes: 1 });
  });

  test('standing where the enemy needs a stone', () => {
    lay('..... .22.. .2... ..... 1...1', {});
    expect(why(e, PLACE | at(2, 2))).toEqual({ t: 'blocks' });
  });

  test('two squares to come, of which only one can be stopped', () => {
    lay('.1... 1.1.. ..... ..... 2.2.2', {});
    expect(why(e, PLACE | at(1, 1))).toEqual({ t: 'sure' });
  });

  test('one square to come', () => {
    lay('1.... 1.... ..... ..... 2.2.2', {});
    expect(why(e, PLACE | at(0, 1))).toEqual({ t: 'soon' });
  });

  test('taking the stone without which the enemy has no square', () => {
    lay('11..2 11..2 ..... .22.. 2.2.1', { phase: Phase.Move, pending: 1 });
    expect(why(e, TAKE | at(3, 1))).toEqual({ t: 'blocks' });
  });

  test('taking a stone that leaves the enemy another square to complete', () => {
    lay('11.22 11..2 ..... ...22 .2..2', { phase: Phase.Move, pending: 1 });
    expect(why(e, TAKE | at(0, 4))).toBeNull();
    // This one is part of the one square, and the only stone that can get to the other.
    expect(why(e, TAKE | at(3, 3))).toEqual({ t: 'blocks' });
  });

  test('standing in the way of a stone, though not where the enemy needs it', () => {
    lay('1..22 1...2 ....1 ..... 1..2.', { phase: Phase.Move });
    expect(why(e, mkMove(at(1, 0), at(1, 3)))).toEqual({ t: 'blocks' });
    expect(why(e, mkMove(at(2, 4), at(2, 3)))).toBeNull();
  });

  test('a square that nothing can be taken for', () => {
    // By these rules a stone in a square is always safe, and one step is as far as a stone goes.
    const { engine: rule } = presetById('yanan')!;
    const move = mkMove(at(2, 2, 6), at(1, 2, 6));
    lay('.11... .1.... ..1... ...... ....22 1...22', { phase: Phase.Move }, rule);
    expect(why(e, move)).toBeNull();
    lay('.11... .1.... ..1... 2..... ....22 1...22', { phase: Phase.Move }, rule);
    expect(why(e, move)).toMatchObject({ t: 'makes', takes: 1 });
    // The enemy cannot move after this one, and what has to be lifted is a stone of one's own.
    lay('.11... .1.... ..1... ....11 ...122 ...122', { phase: Phase.Move }, rule);
    expect(why(e, move)).toBeNull();
    e.apply(move);
    expect(e.view()).toMatchObject({ side: 0, pending: 1, yielding: true });
  });

  test('nothing in particular', () => {
    lay('..... ..... ..1.. ..... 2....', {});
    expect(why(e, PLACE | at(0, 4))).toBeNull();
    // What could be had before is no reason for a move that does not take it.
    lay('11... 1.... ..... ..... 2.2.2', {});
    expect(why(e, PLACE | at(4, 1))).toBeNull();
  });

  test('a side that has nothing left to place completes nothing by placing', () => {
    // Laid out by hand, the two may have a different number of stones left.
    const { engine: rule } = presetById('qiafang')!;
    const ask = (stones: Record<number, 1 | 2>, hand: [number, number], p: number) => {
      const cells = Array.from({ length: rule.cols * rule.rows }, (_, q) => stones[q] ?? 0);
      e.setRule(rule);
      expect(e.lay(cells, hand, 1)).toBeNull();
      return why(e, PLACE | p);
    };
    const own = { 16: 2, 17: 2, 40: 1, 42: 1, 46: 1 } as const;
    expect(ask(own, [5, 3], 23)).toEqual({ t: 'soon' });
    expect(ask(own, [5, 1], 23)).toBeNull();
    const his = { 16: 1, 17: 1, 23: 1, 40: 2, 42: 2, 46: 2 } as const;
    expect(ask(his, [2, 5], 24)).toEqual({ t: 'blocks' });
    expect(ask(his, [0, 5], 24)).toBeNull();
  });

  test('moving out of a square and back into it', () => {
    lay('11... 11... ..... ...22 ...21', { phase: Phase.Move });
    expect(why(e, mkMove(at(1, 1), at(1, 2)))).toEqual({ t: 'sure' });
  });

  /** Where a side could complete something if it were its turn. */
  const goals = (from: Uint8Array, who: Side) => {
    e.load(Uint8Array.from(from, (x, i) => (i === 0 ? who : i === 2 ? 0 : x)));
    const { phase, hand } = e.view();
    const all = phase === Phase.Place && !hand[who] ? [] : e.actions().filter((x) => kindOf(x) !== TAKE && e.gain(x) > 0);
    e.load(from);
    return new Set(all.map(toOf));
  };

  // What is said has to be true under all rules, and the position must be the same afterwards.
  test.each(PRESETS.map((p) => [p.id, p.engine] as const))('is true in games by the rules of %s', (_, rule) => {
    const heard = new Map<string, number>();
    let slowest = 0;
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    e.setRule(rule);
    e.reset();
    for (let i = 0; i < 260; i++) {
      const v = e.view();
      if (v.phase === Phase.Over) e.reset();
      const legal = e.actions();
      // Now and then the best that can be had at once, so that shapes come about.
      const good = legal.filter((a) => kindOf(a) !== TAKE && e.gain(a) > 0);
      const a = good.length && random(3) ? good[random(good.length)] : legal[random(legal.length)];
      const here = e.save();
      const t0 = performance.now();
      const w = why(e, a);
      slowest = Math.max(slowest, performance.now() - t0);
      expect(e.save()).toEqual(here);
      heard.set(w?.t ?? 'nothing', (heard.get(w?.t ?? 'nothing') ?? 0) + 1);
      const { side } = e.view();
      const foe = (1 - side) as Side;
      const threats = w?.t === 'blocks' ? goals(here, foe) : new Set<number>();
      const effect = e.apply(a)!;
      if (w?.t === 'makes') {
        expect(effect.gain).toBeGreaterThan(0);
        // What cannot be taken now has been noted, by rules under which it is.
        if (w.takes) expect([e.view().side, e.view().pending, e.view().yielding]).toEqual([side, w.takes, false]);
        else expect([rule.placeMode, kindOf(a)]).toEqual([3, PLACE]);
      }
      if (w?.t === 'blocks' || w?.t === 'soon') expect([e.view().side, e.view().pending, effect.gain]).toEqual([1 - side, 0, 0]);
      if (w?.t === 'blocks') {
        // Without that stone nothing can be completed. A stone of one's own stands where it was needed.
        if (kindOf(a) === TAKE) expect([threats.size > 0, goals(e.save(), foe).size]).toEqual([true, 0]);
        else expect([...threats]).toContain(toOf(a));
      }
      if (w?.t === 'sure') {
        const there = e.save();
        for (const r of e.actions()) {
          e.load(there);
          e.apply(r);
          expect(e.view().side).toBe(side);
          expect(e.actions().some((x) => kindOf(x) !== TAKE && e.gain(x) > 0)).toBe(true);
        }
        e.load(there);
      }
    }
    console.log(_, [...heard].map((x) => x.join(' ')).join(', '), 'slowest', slowest.toFixed(1), 'ms');
  });
});
