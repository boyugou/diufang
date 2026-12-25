import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TERMS } from '../src/content/glossary';
import { LORE } from '../src/content/lore';
import { describeRule } from '../src/content/rules';
import { capital, enNumber, madeText, safeText, shapeName, zhNumber } from '../src/content/say';
import {
  at,
  DRAW,
  END_QUIET,
  Engine,
  MOVE,
  PLACE,
  Phase,
  TAKE,
  fromOf,
  kindOf,
  makePosition,
  mkMove,
  toOf,
  type Effect,
  type Shape,
  type Side,
  type View,
} from '../src/engine/engine';
import { PRESETS, fillHands, presetById, type RuleSpec } from '../src/engine/rules';
import type { Text } from '../src/i18n';

const engine = new Engine(new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url))));

function expectWhole({ zh, en }: Text) {
  expect(zh).toMatch(/^[^,;:?!]*\p{Script=Han}[^,;:?!]*$/u);
  expect(en).toMatch(/[a-z]/i);
  for (const text of [zh, en]) expect(text).not.toMatch(/undefined|NaN|null|true|false|\s{2}|^\s|\s$/);
}

/** Every shape the engine scores, found by dropping the last stone into each point of a full board. */
function scoring(rule: RuleSpec) {
  const found: Shape[] = [];
  for (let last = 0; last < rule.cols * rule.rows; last++) {
    const board = Array.from({ length: rule.cols * rule.rows }, (_, p) => (p === last ? 0 : 1));
    engine.load(makePosition(board, { phase: Phase.Place, hand: [1, 1], placed: board.length - 1 }));
    found.push(...engine.apply(PLACE | at(last))!.shapes);
  }
  return found;
}
/** Lines run both ways, so on an oblong board one sort of line comes in two lengths. */
const sort = ({ kind, cells, gain }: Pick<Shape, 'kind' | 'cells' | 'gain'>) =>
  `${kind} of ${kind === 'line' ? 'full length' : cells.length} takes ${gain}`;

/** The whole text is there in both languages, and lists the very shapes that the engine scores. */
function expectTrue(rule: RuleSpec) {
  const sections = describeRule(rule);
  expect(sections.map((s) => s.id)).toEqual(['goal', 'place', 'form', 'take', 'press', 'move', 'end']);
  for (const { title, lines } of sections) {
    expect(lines.length).toBeGreaterThan(0);
    for (const text of [title, ...lines]) {
      expectWhole(text);
      expect(text.en.replace(/\([^)]*\)/g, '')).not.toMatch(/\p{Script=Han}/u);
    }
  }

  engine.setRule({ ...rule, placeMode: 1, noCorners: 0 });
  const shapes = sections[2].shapes!;
  const scored = scoring(rule);
  expect(new Set(shapes.filter((s) => s.name.en !== TERMS.double.en).map(sort))).toEqual(new Set(scored.map(sort)));
  for (const s of scored) {
    const { zh, en } = shapeName(s, rule);
    expect(shapes.find((x) => sort(x) === sort(s))!.name).toMatchObject({ zh, en });
  }
  const kinds = new Set(scored.map((s) => s.kind.replace(/Big|Small/, '')));
  const words = { square: '方', line: '溜', diag: '斜线', tiger: '老虎爪' };
  const named = Object.entries(words).filter(([, word]) => safeText(rule).zh.includes(word));
  if (kinds.size > 2) expect(safeText(rule).zh).toContain('成了形');
  else expect(new Set(named.map(([kind]) => kind))).toEqual(kinds);
  for (const { kind, name, how, cells, last, gain } of shapes) {
    expectWhole(name);
    expectWhole(how);
    const board = Array.from({ length: rule.cols * rule.rows }, (_, p) => (p !== last && cells.includes(p) ? 1 : 0));
    engine.load(makePosition(board, { phase: Phase.Place, hand: [1, 1], placed: cells.length }));
    const done = engine.apply(PLACE | at(last))!;
    expect(done.gain).toBe(gain);
    expect(new Set(done.shapes.map((s) => s.kind))).toEqual(new Set([kind]));
    expect(done.formed).toEqual([...cells].sort((a, b) => a - b));
  }
}

/** Whole numbers from 0 to n. The same seed always gives the same ones. */
const dice = (seed: number) => (n: number) => {
  seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
  return (seed >> 12) % (n + 1);
};

function madeUp(seed: number): RuleSpec {
  const upTo = dice(seed);
  const edge = upTo(3);
  return fillHands({
    cols: 4 + upTo(4),
    rows: 4 + upTo(4),
    hand: [0, 0],
    centerFirst: upTo(1),
    noCorners: upTo(1),
    placeMode: upTo(3),
    press: upTo(2),
    pressBonus: upTo(1),
    pressFirst: upTo(2),
    moveFirst: upTo(2),
    slide: upTo(1),
    palace: upTo(1),
    square: upTo(2),
    lineEdge: edge,
    lineInner: upTo(1) ? edge : upTo(3),
    diag: Array.from({ length: 6 }, () => upTo(2)),
    tigerBig: upTo(4),
    tigerSmall: upTo(3),
    protect: upTo(2),
    loseBelow: 1 + upTo(4),
    stuck: upTo(2),
    quiet: upTo(30),
    quietResult: upTo(2),
    repeat: upTo(2),
    surround: upTo(1),
  });
}

interface Step {
  before: View;
  action: number;
  done: Effect;
  after: View;
}
const lastLine = (rule: RuleSpec, id: 'move' | 'end') => describeRule(rule).find((s) => s.id === id)!.lines.at(-1)!;
/** Whether a text says this. Both languages must, or neither. */
const says = ({ zh, en }: Text, inZh: string, inEn: string) => {
  expect(en.includes(inEn)).toBe(zh.includes(inZh));
  return zh.includes(inZh);
};

/** Follows a game by the sentence on repeats: does the engine bar the shapes that it names, and no others? */
function barsAsTold(rule: RuleSpec) {
  const repeats = lastLine(rule, 'move');
  const sameShape = says(repeats, '走子时刚凑成的', 'Once you have completed');
  const sameStone = says(repeats, '的那一子，接着再凑成', 'A stone that has just completed');
  const latest = [0, 1].map(() => ({ shapes: [] as string[], stone: -1 }));
  return ({ before, action, done, after }: Step) => {
    const mine = latest[before.side];
    let asTold = true;
    if (kindOf(action) === MOVE) {
      const [from, to] = [fromOf(action), toOf(action)];
      const again = (s: Shape) => (sameShape && mine.shapes.includes(s.cells.join())) || (sameStone && mine.stone === from);
      const fresh = done.shapes.filter((s) => !again(s));
      asTold = done.shapes.every((s) => s.barred === again(s));
      if (fresh.length) mine.shapes = fresh.map((s) => s.cells.join());
      if (fresh.length || mine.stone === from) mine.stone = to;
    }
    for (const who of [0, 1]) if (after.cells[latest[who].stone] !== who + 1) latest[who].stone = -1;
    return asTold;
  };
}

/** Follows a game by the sentence on quiet moves: does the engine count them, and end the game, just so? */
function endsAsTold(rule: RuleSpec) {
  const quiet = lastLine(rule, 'end');
  const endless = says(quiet, '步数不限', 'no limit on moves');
  expect(says(quiet, `各走${zhNumber(rule.quiet)}步`, `${enNumber(rule.quiet)} ${rule.quiet === 1 ? 'move' : 'moves'} in a row`)).toBe(!endless);
  const byShape = says(quiet, '没凑成', 'completing');
  const byPinch = says(quiet, '没掐到子', 'taking a stone');
  const bySurrounding = says(quiet, '没围死过子', 'surrounding');
  const byExchange = says(quiet, '没再逼子', 'another exchange');
  const counted = says(quiet, '就数子', 'count the stones');
  const compared = says(quiet, '就比谁掐的子多', 'how many stones each side has taken');
  let idle = 0;
  const taken = [0, 0];
  return ({ before, action, done, after }: Step) => {
    if (kindOf(action) === MOVE) idle++;
    if (
      (byShape && done.shapes.some((s) => !s.barred)) ||
      (byPinch && kindOf(action) === TAKE && !before.yielding) ||
      (byExchange && before.again) ||
      (bySurrounding && done.surrounded.length)
    )
      idle = 0;
    // What is given up of one's own accord goes to the other side.
    if (kindOf(action) === TAKE) taken[before.yielding ? 1 - before.side : before.side]++;
    taken[before.side] += done.surrounded.length;
    if (endless) return after.end !== END_QUIET;
    if (after.pending && !after.yielding) return true; // the turn goes on
    if (idle < 2 * rule.quiet) return after.phase === Phase.Move ? after.quiet === idle : after.end !== END_QUIET;
    const [a, b] = counted ? after.stones : compared ? taken : [0, 0];
    return after.end === END_QUIET && after.winner === (a === b ? DRAW : a > b ? 0 : 1);
  };
}

/**
 * Plays a game at random, and holds what is said of every step against what the engine does.
 *
 * Blind play seldom completes a shape. So in most games both sides like to do that, and to take their last move back,
 * which opens a shape that they have just closed.
 */
function expectTrueInPlay(rule: RuleSpec, seed: number) {
  const upTo = dice(seed);
  const keen = seed % 4 > 0;
  const back = [-1, -1];
  const safe = safeText(rule);
  const [barred, ended] = [barsAsTold(rule), endsAsTold(rule)];
  const wrong: unknown[] = [];
  const heard = new Map<string, Text>();
  engine.setRule(rule);
  engine.reset();
  let before = engine.view();
  for (let step = 0; step < 400 && before.phase !== Phase.Over; step++) {
    const { side, yielding, cells } = before;
    const actions = engine.actions();
    if (kindOf(actions[0]) === TAKE && !yielding) {
      const enemy = [...cells.keys()].filter((p) => cells[p] === 2 - side);
      const formed = engine.formed((1 - side) as Side);
      const loose = enemy.filter((p) => !formed.includes(p));
      const free = safe.zh.includes('哪个') || (safe.zh.includes('还有散子') && !loose.length);
      const allowed = (free ? enemy : loose).join();
      if (actions.map(toOf).join() !== allowed) wrong.push({ safe, step, allowed });
    }
    const tempting = actions.filter((a) => keen && (engine.gain(a) > 0 || a === back[side]));
    const choice = tempting.length && upTo(3) ? tempting : actions;
    const action = choice[upTo(choice.length - 1)];
    if (kindOf(action) === MOVE) back[side] = mkMove(toOf(action), fromOf(action));
    const done = engine.apply(action)!;
    const after = engine.view();
    const made = madeText(done, rule);
    if (made) heard.set(made.zh + made.en, made);
    if ((made !== null) !== (done.shapes.some((s) => !s.barred) || done.surrounded.length > 0)) wrong.push({ made, step, done });
    if (!barred({ before, action, done, after })) wrong.push({ repeats: done, step });
    if (!ended({ before, action, done, after })) wrong.push({ quiet: after.quiet, end: after.end, winner: after.winner, step });
    before = after;
  }
  expect(wrong).toEqual([]);
  expect(safe.zh.length).toBeLessThanOrEqual(24);
  for (const text of [safe, ...heard.values()]) expectWhole(text);
}

describe.each(PRESETS.map((p) => [p.id, p] as const))('%s', (id, preset) => {
  it('has rules in words that the engine agrees with', () => expectTrue(preset.engine));

  it('says the truth while a game is played', () => {
    for (let seed = 1; seed <= 40; seed++) expectTrueInPlay(preset.engine, seed);
  });

  it('has a story, and says what is recorded and what is ours', () => {
    const { story, notes, sources } = LORE[id]!;
    for (const text of [...story, ...notes.map((n) => n.text), ...sources.map((s) => s.title)]) expectWhole(text);
    expect(story.length).toBeGreaterThan(0);
    expect(new Set(notes.map((n) => n.recorded))).toEqual(new Set([true, false]));
    for (const { url } of sources) expect(URL.canParse(url)).toBe(true);
  });
});

it('describes any made-up rule set', () => {
  for (let seed = 1; seed <= 500; seed++) {
    expectTrue(madeUp(seed));
    expectTrueInPlay(madeUp(seed), seed);
  }
});

// a: own stones, b: enemy stones, *: where the last stone arrives
it.each([
  ['wufang', 'aa... a*... ..... ..... .....', '成了一方', 'A square'],
  ['wufang', 'aaa.. a*a.. ..... ..... .....', '成了个双方', 'A double square'],
  ['wufang', 'aa... a*a.. .aa.. ..... .....', '成了两个方', 'Two squares'],
  ['wufang', 'aaa.. a*a.. aaa.. ..... .....', '成了四个方', 'Four squares'],
  ['wufang', 'aa*aa ..... ..... ..... .....', null, null],
  ['qifang', '....... ....... ....... aaa*aaa ....... ....... .......', '成了一溜', 'A line'],
  ['qifang', '...a... ...a... ...a... aaa*aaa ...a... ...a... ...a...', '成了两溜', 'Two lines'],
  ['qifang', '....... ....... ..aa... aaa*aaa ....... ....... .......', '连方带溜', 'A square and a line'],
  ['xinjiang', '......a ......a ......a ......* ......a ......a ......a', '成了边溜', 'An edge line'],
  ['xinjiang', '....... ....... ....... aaa*aaa ....... ....... .......', '成了中溜', 'An inner line'],
  ['wuhu', '..a.. .*... a.... ..... .....', '成了三斜', 'A diagonal of three'],
  ['wuhu', 'a.... .a... ..*.. ...a. ....a', '成了通天', 'A full diagonal'],
  ['wuhu', 'a...a .a.a. ..*.. .a.a. a...a', '成了两条斜线', 'Two diagonals'],
  ['wuhu', '..a.. a*aaa aa... ..... .....', '连方带溜带斜', 'A square, a line and a diagonal of three'],
  ['dabian', '..... .a.a. ..*.. .a.a. .....', '成了小老虎爪', 'A small tiger claw'],
  ['dabian', 'a...a ..... ..*.. ..... a...a', '成了大老虎爪', 'A big tiger claw'],
  ['dabian', 'a...a .a.a. ..*.. .a.a. a...a', '连斜带爪', 'Two diagonals and two tiger claws'],
  ['weifang', 'b*..... a...... ....... ....... ....... ....... .......', '围死一子', 'One stone surrounded'],
  ['weifang', 'bb*a... aaaa... ....... ....... ....... ....... .......', '成了一方，围死两子', 'A square and two stones surrounded'],
])('%s, %s: %s', (id, drawing, zh, en) => {
  const rule = presetById(id)!.engine;
  const points = drawing.replaceAll(' ', '');
  const board = [...points].map((c) => (c === 'a' ? 1 : c === 'b' ? 2 : 0));
  engine.setRule({ ...rule, placeMode: 1 });
  engine.load(makePosition(board, { phase: Phase.Place, hand: [1, 1], placed: 9 }));
  const made = madeText(engine.apply(PLACE | at(points.indexOf('*')))!, rule);
  expect(made && { zh: made.zh, en: capital(made.en) }).toEqual(zh && { zh, en });
});

it('calls a diagonal full only if it runs from corner to corner', () => {
  const name = (id: string, n: number) => shapeName({ kind: 'diag', cells: Array(n).fill(0) }, presetById(id)!.engine).zh;
  expect([name('qifang', 7), name('qifang', 6), name('ningxia', 7)]).toEqual(['通天', '六斜', '七斜']);
});

it('leaves a repeat out', () => {
  const square: Shape = { kind: 'square', cells: [0, 1, 7, 8], gain: 1, barred: true };
  expect(madeText({ shapes: [square], surrounded: [] }, presetById('ningxia')!.engine)).toBeNull();
});

it('gives every term one translation of its own', () => {
  const terms = Object.values(TERMS);
  for (const term of terms) {
    expectWhole(term);
    expectWhole(term.gloss);
    expect(term.pinyin).toMatch(/^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü ]+$/);
  }
  expect(new Set(terms.map((x) => x.zh)).size).toBe(terms.length);
  expect(new Set(terms.map((x) => x.en)).size).toBe(terms.length);
});
