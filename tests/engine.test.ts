import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { at, END_QUIET, Engine, fromOf, kindOf, LAST_ACTION, makePosition, mkMove, MOVE, Phase, TAKE, toOf, winChance } from '../src/engine/engine';
import { fillHands, PRESETS, encodeRule, netFor, presetById } from '../src/engine/rules';

const wasm = new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url)));

const shipped = (id: string) => gunzipSync(readFileSync(new URL(`../src/nets/${id}.bin.gz`, import.meta.url)));

describe.each(PRESETS.map((p) => [p.id, p] as const))('%s', (_id, preset) => {
  it('plays a whole game through WASM with legal engine moves', () => {
    const e = new Engine(wasm);
    e.setRule(preset.engine);
    e.setNet(null);
    e.searchInit(14);
    let steps = 0;
    while (e.view().phase !== Phase.Over) {
      const legal = e.actions();
      const best = e.think(20, 300, 1000)[0];
      expect(legal).toContain(best.action);

      // A saved position must restore to exactly the same choices.
      const saved = e.save();
      e.load(saved);
      expect(e.save()).toEqual(saved);
      expect(e.actions()).toEqual(legal);

      expect(e.apply(best.action)).not.toBeNull();
      expect(++steps).toBeLessThan(3000);
    }
    expect([0, 1, 2]).toContain(e.view().winner);
    expect(e.actions()).toEqual([]);
  });

  it('plays a whole game with the search split into single moves, as the workers do it', () => {
    const e = new Engine(wasm);
    e.setRule(preset.engine);
    e.setNet(null);
    e.searchInit(14);
    while (e.view().phase !== Phase.Over) {
      e.begin(5000);
      const scores = e.actions().map((a) => [e.value(a, 2, -32000, 32000), a] as const);
      e.apply(scores.reduce((best, x) => (x[0] > best[0] ? x : best))[1]);
    }
    expect(e.view().winner).toBeLessThan(3);
  });

  it('knows all the time who would win if nothing were taken any more', () => {
    const e = new Engine(wasm);
    for (const quietResult of [0, 1, 2]) {
      e.setRule({ ...preset.engine, quiet: 6, quietResult });
      const winners = new Set<number>();
      let k = 7;
      for (let game = 0; game < 60; game++) {
        e.reset();
        while (e.view().phase !== Phase.Over) {
          const lead = e.lead();
          const legal = e.actions();
          e.apply(legal[(k = (k * 16807) % 2147483647) % legal.length]);
          const { winner, end } = e.view();
          if (end !== END_QUIET) continue;
          expect(winner).toBe(lead ? (lead > 0 ? 0 : 1) : 2);
          winners.add(winner);
        }
      }
      expect(winners.has(2)).toBe(true);
      expect(winners.size > 1).toBe(quietResult > 0);
    }
  });

  it('has a trained network that fits it and no other rule set', () => {
    const e = new Engine(wasm);
    e.setRule(preset.engine);
    expect(e.setNet(shipped(preset.id))).toBe(true);
    // A file for another board must not be misread: the hand-written weights take over.
    e.setRule({ ...preset.engine, cols: 4, rows: 4, hand: [8, 8] });
    e.setNet(null);
    e.searchInit(12);
    const plain = e.think(3, 20_000, 5000);
    expect(e.setNet(shipped(preset.id))).toBe(false);
    e.searchInit(12);
    expect(e.think(3, 20_000, 5000)).toEqual(plain);
  });

  it('has a full board of stones and its own network slot', () => {
    const r = preset.engine;
    expect(r.hand[0] + r.hand[1]).toBe(r.cols * r.rows);
    expect(encodeRule(r)).toHaveLength(40);
    expect(netFor(r)).toEqual({ id: preset.id, exact: true });
  });
});

/** An engine holding a position drawn with `a` and `b` for the two sides and `x` for dead stones. */
function drawn(rule: string, rows: string[], o: Parameters<typeof makePosition>[1] = {}) {
  const e = new Engine(wasm);
  e.setRule(presetById(rule)!.engine);
  e.load(makePosition([...rows.join('')].map((c) => '.abx'.indexOf(c)), o));
  return e;
}

describe('the shapes an action completes', () => {
  it('come one by one when two squares close together', () => {
    const e = drawn('wufang', ['.aaa.', '.a.a.', '..a..', 'b.b.b', '.b.b.']);
    const fx = e.apply(mkMove(12, 7))!;
    expect(fx.shapes).toEqual([
      { kind: 'square', cells: [1, 2, 6, 7], gain: 1, barred: false },
      { kind: 'square', cells: [2, 3, 7, 8], gain: 1, barred: false },
    ]);
    expect(fx.formed).toEqual([1, 2, 3, 6, 7, 8]);
    expect(e.view().pending).toBe(2);
  });

  it('name lines, diagonals and tiger claws', () => {
    const line = drawn('qifang', ['aaaaaa.', '......a', '.......', 'b.b.b.b', '.......', '.......', '.......']);
    expect(line.apply(mkMove(13, 6))!.shapes).toEqual([{ kind: 'line', cells: [0, 1, 2, 3, 4, 5, 6], gain: 3, barred: false }]);

    const claws = drawn('dabian', ['a...a', '.a.a.', '.....', '.a.a.', 'a.b.a'], { phase: Phase.Place, hand: [5, 11], placed: 9 });
    expect(claws.apply(12)!.shapes.map((x) => [x.kind, x.gain])).toEqual([['diag', 4], ['diag', 4], ['tigerBig', 4], ['tigerSmall', 3]]);
  });

  it('say so when the repetition rule denies a capture', () => {
    const e = drawn('ningxia', ['aa.....', 'a.a....', '.......', '.......', '......b', 'b......', 'b.b.b..', '.b.....']);
    expect(e.apply(mkMove(9, 8))!.shapes).toEqual([{ kind: 'square', cells: [0, 1, 7, 8], gain: 1, barred: false }]);
    e.apply(e.actions()[0]);
    const quiet = () => e.apply(e.actions().find((a) => e.gain(a) === 0)!);
    quiet();
    e.apply(mkMove(8, 9));
    quiet();
    const again = e.apply(mkMove(9, 8))!;
    expect(again.shapes).toEqual([{ kind: 'square', cells: [0, 1, 7, 8], gain: 1, barred: true }]);
    expect(again).toMatchObject({ gain: 0, barred: true });
    expect(e.view().side).toBe(1);
  });
});

describe('a large board', () => {
  it('has room for every point in an action, and changes none that a small board has', () => {
    const all = Array.from({ length: 225 }, (_, p) => p);
    for (const p of all) {
      expect([toOf(at(p)), toOf(TAKE | at(p)), kindOf(at(p)), kindOf(TAKE | at(p))]).toEqual([p, p, 0, TAKE]);
      for (const q of all) {
        const a = mkMove(p, q);
        if (fromOf(a) !== p || toOf(a) !== q || kindOf(a) !== MOVE || a > LAST_ACTION) expect.fail(`${p} to ${q}: ${a}`);
        if (Math.max(p, q) < 128 && a !== (MOVE | (p << 7) | q)) expect.fail(`${p} to ${q} has changed`);
      }
    }
  });

  it('shows what happens in its last corner', () => {
    const e = new Engine(wasm);
    e.setRule(fillHands({ ...presetById('wufang')!.engine, cols: 15, rows: 15 }));
    const play = (p: number, kind = 0) => {
      expect(e.actions()).toContain(kind | at(p));
      return e.apply(kind | at(p))!;
    };
    for (const p of [208, 0, 209, 1, 223, 2]) expect(play(p)).toMatchObject({ formed: [], gain: 0 });
    expect(play(224)).toMatchObject({ formed: [208, 209, 223, 224], gain: 1, shapes: [{ kind: 'square', cells: [208, 209, 223, 224], gain: 1, barred: false }] });
    expect(e.formed(0)).toEqual([208, 209, 223, 224]);
    expect([224, 2, 100].map((p) => e.reason(p))).toEqual(['own', null, 'empty']);
    play(2, TAKE);
    expect(e.view()).toMatchObject({ side: 1, stones: [4, 2], hand: [109, 109], placed: 7 });
    expect(e.view().cells[2]).toBe(3);
  });

  it('gives way to a small one and comes back', () => {
    const e = new Engine(wasm);
    e.searchInit(14);
    const sizes = [5, 15, 8, 9].map((n) => fillHands({ ...presetById('wufang')!.engine, cols: n, rows: n }));
    for (const r of [...sizes, ...sizes]) {
      e.setRule(r);
      e.setNet(null);
      expect(e.actions()).toHaveLength(r.cols * r.rows);
      const moves = e.think(3, 2000, 1000);
      // On a large board the search soon leaves the unpromising ones alone.
      expect(moves).toHaveLength(r.cols * r.rows > 64 ? 24 : r.cols * r.rows);
      expect(e.line(moves[0].action, 3)[0]).toBe(moves[0].action);
      expect(e.nodes()).toBeGreaterThan(100);
      e.apply(moves[0].action);
      expect(e.save()).toHaveLength(26 + r.cols * r.rows);
    }
  });
});

describe('the reason a point is refused', () => {
  it('protects a completed shape while loose stones remain', () => {
    const e = drawn('wufang', ['aa...', 'a.a..', '.....', 'bb...', 'bb..b']);
    e.apply(mkMove(7, 6));
    expect(e.actions().map((a) => a & 127)).toEqual([24]);
    expect([15, 24, 0, 12].map((p) => e.reason(p))).toEqual(['formed', null, 'own', 'empty']);

    const bare = drawn('wufang', ['aa...', 'a.a..', '.....', 'bb...', 'bb...']);
    bare.apply(mkMove(7, 6));
    expect(bare.reason(15)).toBeNull();
  });

  it('knows the rule set that never breaks a shape', () => {
    const e = drawn('qiafang', ['aa.....', 'a.a....', '.......', '.......', '.......', 'bb.....', 'bb....b']);
    e.apply(mkMove(9, 8));
    expect([35, 48].map((p) => e.reason(p))).toEqual(['formedAlways', null]);
  });

  it('covers placing and moving', () => {
    const place = new Engine(wasm);
    place.setRule(presetById('qifang')!.engine);
    expect([0, 24].map((p) => place.reason(p))).toEqual(['centre', null]);
    place.apply(24);
    expect([0, 24].map((p) => place.reason(p))).toEqual([null, 'occupied']);
    const dead = drawn('qifang', ['x......', ...Array(6).fill('.......')], { phase: Phase.Place, hand: [20, 20], placed: 9 });
    expect(dead.reason(0)).toBe('dead');

    const move = drawn('wufang', ['ab...', 'b....', '..a..', 'a.a..', '..b.b']);
    expect([0, 1, 4, 12].map((p) => move.reason(p))).toEqual(['blocked', 'enemy', 'empty', null]);
  });
});

it('refuses an illegal action', () => {
  const e = new Engine(wasm);
  e.setRule(PRESETS[0].engine);
  expect(e.apply(0)).toBeNull(); // the first stone belongs on the centre
  expect(e.apply(24)).not.toBeNull();
});

describe('a saved position that does not fit', () => {
  const e = new Engine(wasm);
  e.setRule(presetById('wufang')!.engine);
  e.apply(e.actions()[3]);
  const good = e.save();
  const spoilt = (at: number, v: number) => Object.assign(good.slice(), { [at]: v });
  const seven = new Engine(wasm);
  seven.setRule(presetById('qifang')!.engine);

  it.each([
    ['of the older, shorter format', Uint8Array.from([...good.slice(0, 20), ...good.slice(24)])],
    ['cut short', good.slice(0, -1)],
    ['of another board', seven.save()],
    ['empty', new Uint8Array()],
    ['longer than the buffer', new Uint8Array(1 << 17)],
    ['with an unknown stone', spoilt(good.length - 1, 7)],
    ['with a wrong stone count', spoilt(13, 9)],
    ['with an unknown phase', spoilt(1, 4)],
    ['with a stone to give up while placing', spoilt(3, 1)],
    ['with a second exchange while placing', spoilt(3, 2)],
    ['with an exchange that nobody began', Object.assign(spoilt(1, 1), { 2: 1 })],
    ['with a first shape by nobody', spoilt(24, 2)],
  ])('is refused and changes nothing: %s', (_what, bytes) => {
    expect(() => e.load(bytes)).toThrow(RangeError);
    expect(e.save()).toEqual(good);
  });
});

it('keeps its memory between two powers of two where the browser would lose track of it', () => {
  vi.stubGlobal('structuredClone', undefined);
  const e = new Engine(wasm);
  vi.unstubAllGlobals();
  const pages = () => (e as unknown as { x: { memory: WebAssembly.Memory } }).x.memory.buffer.byteLength / 65536;
  expect(pages()).toBeGreaterThan(512);
  // As the workers do: the largest table once, then one rule set after the other.
  e.searchInit(20);
  for (const p of [...PRESETS, ...PRESETS]) {
    e.setRule(p.engine);
    e.setNet(shipped(netFor(p.engine)!.id));
    e.searchClear();
    e.think(3, 1000, 1);
  }
  expect(pages()).toBeLessThan(1024);
});

it('turns scores into winning chances', () => {
  expect(winChance(0)).toBe(0.5);
  expect(winChance(29990)).toBe(1);
  expect(winChance(-29990)).toBe(0);
});
