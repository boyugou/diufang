import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { familiar, fieldsOf, isOwn, paired, tidy } from '../src/content/own';
import { describeRule } from '../src/content/rules';
import { Engine, Phase, kindOf, TAKE } from '../src/engine/engine';
import { PRESETS, type RuleSpec } from '../src/engine/rules';
import { scenesFor, type Chapter, type Scene } from '../src/game/demo';
import { breathe } from './setup';

const wasm = new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url)));
const engine = new Engine(wasm);
engine.searchInit(12);

/** Repeatable random numbers. */
function dice(seed: number) {
  let s = seed;
  return (n: number) => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return (s >> 12) % n;
  };
}

/** Somebody who tries out the controls of the editor in any order, starting from a shipped set. */
function* tinkering(seed: number, edits: number): Generator<RuleSpec> {
  const roll = dice(seed);
  let wish = PRESETS[seed % PRESETS.length].engine;
  for (let i = 0; i < edits; i++) {
    const fields = fieldsOf(wish);
    const f = fields[roll(fields.length)];
    expect(f.values, f.id).toContain(f.value);
    expect(new Set(f.values).size, f.id).toBe(f.values.length);
    const v = f.values[roll(f.values.length)];
    wish = f.set(v);
    // What was chosen is what is shown.
    const now = fieldsOf(wish).find((x) => x.id === f.id)!;
    expect(now?.value, `${f.id} = ${v}`).toBe(v);
    yield tidy(wish);
  }
}

/** Plays a game to its end with moves that are mostly random and now and then the engine's own. */
function playOut(rule: RuleSpec, roll: (n: number) => number) {
  engine.setRule(rule);
  engine.setNet(null);
  engine.searchClear();
  let steps = 0;
  let turns = 0;
  while (engine.view().phase !== Phase.Over) {
    const legal = engine.actions();
    expect(legal.length, `stuck without an end: ${JSON.stringify(rule)}`).toBeGreaterThan(0);
    const a = roll(12) ? legal[roll(legal.length)] : engine.think(6, 60, 1000)[0].action;
    expect(legal).toContain(a);
    if (engine.view().phase === Phase.Move && kindOf(a) !== TAKE) turns++;
    expect(engine.apply(a)).not.toBeNull();
    if (++steps > 4000) return { turns, end: 0 };
  }
  return { turns, end: engine.view().end };
}

describe('the editor of own rules', () => {
  it.each(PRESETS.map((p) => [p.id, p.engine] as const))('leaves %s as it is', (_id, rule) => {
    expect(tidy(rule)).toEqual(rule);
    expect(isOwn(rule)).toBe(false);
    for (const f of fieldsOf(rule)) expect(tidy(f.set(f.value)), f.id).toEqual(rule);
  });

  it('never leads to rules the engine cannot play', async () => {
    let endless = 0;
    let lifeless = 0;
    let games = 0;
    for (let seed = 1; seed <= 120; seed++) {
      await breathe();
      const roll = dice(seed * 31);
      for (const rule of tinkering(seed, 25)) {
        expect(tidy(rule)).toEqual(rule);
        if (roll(4)) continue;
        games++;
        const { turns, end } = playOut(rule, roll);
        if (!end) {
          expect(rule.quiet, 'only without a limit on moves may a game go on and on').toBe(0);
          endless++;
        }
        // Rules under which nobody ever gets to move would not be a game.
        if (!turns) lifeless++;
      }
    }
    expect(games).toBeGreaterThan(500);
    expect(endless).toBeLessThan(games / 10);
    expect(lifeless).toBeLessThan(games / 10);
  }, 180_000);

  it('describes every state in both languages', () => {
    // One expectation for all of them: there are too many texts for one each.
    const bad = new Set<string>();
    for (let seed = 200; seed <= 240; seed++) {
      for (const rule of tinkering(seed, 20)) {
        const texts = [familiar(rule), ...describeRule(rule).flatMap((s) => [s.title, ...s.lines])];
        for (const f of fieldsOf(rule)) {
          texts.push(f.label, ...f.values.map((v) => f.text(v)));
          if (f.hint) texts.push(f.hint);
          if (f.note) texts.push(...f.values.map((v) => f.note!(v)));
        }
        for (const { zh, en } of texts) for (const s of [zh, en]) if (!/\S/.test(s) || /undefined|NaN|null|\s{2}/.test(s)) bad.add(s);
      }
    }
    expect([...bad]).toEqual([]);
  });

  it('brings a setting back when it makes sense again', () => {
    const size = (r: RuleSpec, cols: number, rows: number) => fieldsOf(r).find((f) => f.id === 'size')!.set(paired(cols, rows));
    const palace = PRESETS.find((p) => p.id === 'qiafang')!.engine;
    const even = size(palace, 6, 6);
    expect(tidy(even)).toMatchObject({ cols: 6, rows: 6, palace: 0, centerFirst: 0, hand: [18, 18] });
    expect(tidy(size(even, 7, 7))).toEqual(palace);
    expect(tidy(size(size(palace, 15, 15), 7, 7))).toEqual(palace);
  });
});

/** Plays a scene the way the board does, and hands back what happened. */
function perform({ rule, start, beats }: Scene) {
  const e = new Engine(wasm);
  e.setRule(rule);
  e.load(start);
  const effects = beats.flatMap((b) => {
    if (b.act === undefined) return [];
    const fx = e.apply(b.act);
    expect(fx, `${b.act}`).not.toBeNull();
    return [fx!];
  });
  return { effects, view: e.view() };
}
const CHAPTERS: Chapter[] = ['fresh', 'goal', 'place', 'form', 'take', 'press', 'move', 'end'];

describe('the demonstrations on the board', () => {
  it.each(PRESETS.map((p) => [p.id, p.engine] as const))('show every chapter of %s', (_id, rule) => {
    for (const chapter of CHAPTERS) {
      const scenes = scenesFor(engine, rule, chapter);
      expect(scenes.length, chapter).toBeGreaterThan(0);
      for (const s of scenes) {
        expect(s, chapter).not.toBeNull();
        perform(s!);
      }
    }
  });

  it.each(PRESETS.map((p) => [p.id, p.engine] as const))('agree with the text of %s', (_id, rule) => {
    const only = (chapter: Chapter) => perform(scenesFor(engine, rule, chapter)[0]!);
    expect(only('goal').view).toMatchObject({ phase: Phase.Over, winner: 0 });
    expect(only('goal').view.stones[1]).toBe(rule.loseBelow - 1);
    const shapes = describeRule(rule).find((s) => s.id === 'form')!.shapes!;
    const shown = scenesFor(engine, rule, 'form').map((s) => perform(s!).effects[0]);
    expect(shown.map((fx) => fx.gain)).toEqual(shapes.map((s) => s.gain));
    expect(shown.map((fx) => fx.formed)).toEqual(shapes.map((s) => [...s.cells].sort((a, b) => a - b)));
    if (!rule.surround) {
      const { view, effects } = only('end');
      if (rule.stuck) expect(view.stones[0]).toBe(rule.loseBelow);
      else expect(view).toMatchObject({ phase: Phase.Over, winner: 0, end: 2 });
      expect(effects[0].shapes).toEqual([]);
    }
  });

  it('are there for any rules the editor can make', () => {
    const missing: Record<string, number> = {};
    let all = 0;
    for (let seed = 300; seed <= 340; seed++) {
      for (const rule of tinkering(seed, 12)) {
        all++;
        for (const chapter of CHAPTERS) {
          for (const s of scenesFor(engine, rule, chapter)) {
            if (s) perform(s);
            else missing[chapter] = (missing[chapter] ?? 0) + 1;
          }
        }
      }
    }
    for (const [chapter, n] of Object.entries(missing)) expect(n, chapter).toBeLessThan(all / 20);
  }, 60_000);
});
