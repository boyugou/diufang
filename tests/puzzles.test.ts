import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { long, read, teach, wide, written } from '../scripts/translations';
import { LESSONS } from '../src/content/lessons';
import { PUZZLES, THEMES, type Puzzle } from '../src/content/puzzles';
import type { Ai } from '../src/engine/ai';
import { Engine, fromOf, kindOf, makePosition, mkMove, MOVE, PLACE, Phase, TAKE, toOf, winChance } from '../src/engine/engine';
import { enter } from '../src/engine/levels';
import { presetById } from '../src/engine/rules';
import type { Position } from '../src/engine/worker';
import { better, dayOf, nextFor, puzzleFor, puzzleOf, runOn, skill, Solve, turnsOf } from '../src/game/solve';
import { daily, learned, solved, tried } from '../src/game/store';
import { Table } from '../src/game/table';
import { lang } from '../src/i18n';
import { isLang, isSource } from '../src/languages';
import type { Stage } from '../src/scene/stage';
import { after, promptOf, question } from '../src/ui/puzzle-words';

const wasm = new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url)));
const each = PUZZLES.map((p) => [p.id, p] as const);

it.each(each)('%s plays out as promised', (_id, p) => {
  const e = new Engine(wasm);
  e.setRule(presetById(p.rule)!.engine);
  e.load(p.start);
  const lead = () => e.view().stones[p.side] - e.view().stones[1 - p.side];
  const before = lead();
  expect(e.view().side).toBe(p.side);

  let placed = 0;
  let choices = 0;
  p.line.forEach((a, i) => {
    const mine = e.view().side === p.side;
    if (kindOf(a) === PLACE) placed += mine ? 1 : -1;
    if (mine && i < p.ask) choices = Math.max(choices, e.actions().length);
    if (i === p.ask - 1) expect(mine).toBe(true);
    expect(e.apply(a)).not.toBeNull();
  });
  expect(choices).toBeGreaterThan(1);
  expect(lead() - before - placed).toBe(p.net);

  const end = e.view();
  expect(end.phase === Phase.Over && end.winner === p.side).toBe(p.wins);
  expect(THEMES).toHaveProperty(p.theme);
});

it.each([...new Set(PUZZLES.map((p) => p.rule))])('%s: whoever finds the answer stands well after it', (rule) => {
  const e = new Engine(wasm);
  e.setRule(presetById(rule)!.engine);
  e.setNet(gunzipSync(readFileSync(new URL(`../src/nets/${rule}.bin.gz`, import.meta.url))));
  e.searchInit(16);
  for (const p of PUZZLES.filter((p) => p.rule === rule && !p.wins)) {
    e.load(p.start);
    for (const a of p.line) e.apply(a);
    const chance = winChance(e.think(40, 10_000, Infinity)[0].score);
    expect(e.view().side === p.side ? chance : 1 - chance, p.id).toBeGreaterThan(0.42);
  }
});

it('has no puzzle twice, not even as a mirror image', () => {
  // The id is made from the board, whichever way round it lies.
  expect(new Set(PUZZLES.map((p) => p.id)).size).toBe(PUZZLES.length);
});

it('calls it a threat, or a door that was closed, only where a shape would count', () => {
  // By some rules the same shape does not take twice in a row.
  const e = new Engine(wasm);
  for (const p of PUZZLES) {
    e.setRule(presetById(p.rule)!.engine);
    const at = (n: number) => {
      e.load(p.start);
      for (const a of p.line.slice(0, n)) e.apply(a);
      return e.save();
    };
    /** Where a side could complete something after `n` actions if it were its turn. */
    const goals = (n: number, who: number) => {
      e.load(at(n).map((x, i) => (i === 0 ? who : i === 2 || i === 3 ? 0 : x)));
      return e.actions().filter((a) => kindOf(a) !== TAKE && e.gain(a) > 0).map(toOf);
    };
    for (const t of turnsOf(e, p.start, p.line)) {
      if (t.shut) expect(goals(t.from, 1 - t.side), p.id).toContain(toOf(p.line[t.from]));
      at(t.to);
      if (t.opens && [Phase.Place, Phase.Move].includes(e.view().phase)) expect(goals(t.to, t.side), p.id).not.toEqual([]);
    }
  }
});

it('speaks of two at once, and of a square opened and closed, only where that is what scores', () => {
  const e = new Engine(wasm);
  for (const p of PUZZLES) {
    if (p.theme !== 'double' && p.theme !== 'mill') continue;
    e.setRule(presetById(p.rule)!.engine);
    if (p.theme === 'double') {
      expect(turnsOf(e, p.start, p.line).some((t) => t.side === p.side && t.shapes.length > 1), p.id).toBe(true);
      continue;
    }
    // Points where one of the solver's squares has been opened, and whether a stone that left one, or came to one, scored.
    const open = new Set<number>();
    let scored = false;
    e.load(p.start);
    for (const a of p.line) {
      const mine = e.view().side === p.side && kindOf(a) === MOVE;
      const { shapes } = e.apply(a)!;
      if (!mine) continue;
      const now = e.save();
      e.load(now.map((x, i) => [p.side, Phase.Move, 0, 0][i] ?? x));
      const left = e.apply(mkMove(toOf(a), fromOf(a)))!.shapes.some((s) => s.kind === 'square');
      e.load(now);
      scored ||= shapes.length > 0 && !shapes.some((s) => s.barred) && (left || open.has(toOf(a)));
      if (left) open.add(fromOf(a));
    }
    expect(scored, p.id).toBe(true);
  }
});

const root = fileURLToPath(new URL('..', import.meta.url));
it.each(['zh', 'en', ...written(root)].filter(isLang))('asks its questions briefly in %s', (l) => {
  if (!isSource(l)) teach(l, read(root, l));
  lang.value = l;
  for (const p of PUZZLES) {
    // The display face of Chinese draws 一 as nothing but a dash.
    expect(question(p)).not.toMatch(l === 'zh' ? /undefined|一/ : /undefined|[{}]/);
    // One line of a laptop holds what Chinese and English say. A longer one is set in two, and still reads well at this length.
    expect(long([question(p)], l)).toBeLessThanOrEqual(isSource(l) ? (wide(l) ? 14 : 42) : wide(l) ? 18 : 48);
  }
});

/** A board nobody looks at. */
const stage = () =>
  ({
    near: false,
    time: { finish() {} },
    layout: { point: () => ({ distanceTo: () => 0 }) },
    play: async () => {},
    arrange() {},
    mark() {},
    untie() {},
    carry() {},
    putBack() {},
    refuse() {},
    hop() {},
    whole() {},
  }) as unknown as Stage;

/** The engine without its network and its workers. It can also tell which move but `right` is the worst. */
function thinker(): Ai & { worst(p: Position, right: number): number } {
  const e = new Engine(wasm);
  e.searchInit(16);
  const ask = async (p: Position) => {
    enter(e, p);
    const moves = e.think(5, 20_000, Infinity);
    return { moves, line: moves.length ? e.line(moves[0].action, 8) : [], depth: 5, nodes: e.nodes() };
  };
  const worst = (p: Position, right: number) => {
    enter(e, p);
    e.begin(Infinity);
    const wrong = e.actions().filter((a) => a !== right).map((a) => ({ a, worth: e.value(a, 4, -32000, 32000) }));
    return wrong.reduce((x, y) => (y.worth < x.worth ? y : x)).a;
  };
  const setRule: Ai['setRule'] = async (r) => {
    e.setRule(r);
    e.setNet(null);
    e.searchClear();
  };
  return { setRule, setEffort() {}, analyse: ask, choose: ask, worst, dispose() {} };
}

function sit(p: Puzzle, o: { ai?: Ai; day?: number; late?: boolean; auto?: boolean } = {}) {
  const table = new Table(stage(), new Engine(wasm));
  const s = new Solve(table, o.ai ?? thinker(), new Engine(wasm), p, { day: o.day ?? null, late: o.late, auto: o.auto ?? false, pace: 0 });
  s.open();
  return { s, table };
}
/** Presses the points of an action, as a person would. */
function hand(t: Table, a: number) {
  for (const p of kindOf(a) === MOVE ? [fromOf(a), toOf(a)] : [toOf(a)]) {
    t.press(p);
    t.release(p);
  }
}
const until = (s: Solve, ...states: string[]) => vi.waitFor(() => expect(states).toContain(s.state.value), { timeout: 5000, interval: 1 });
async function solve({ s, table }: ReturnType<typeof sit>) {
  for (let turns = 0; s.state.value !== 'solved'; turns++) {
    // No timer runs in this loop, so no time limit would end it either.
    expect(turns, 'the puzzle is never solved').toBeLessThan(10_000);
    await until(s, 'ask', 'solved');
    if (s.state.value === 'ask' && !table.moving.value) hand(table, s.puzzle.line[table.at.value]);
    await Promise.resolve();
  }
}

beforeEach(() => {
  solved.value = {};
  tried.value = {};
  daily.value = { last: 0, run: 0, best: 0 };
  learned.value = {};
});

describe('solving', () => {
  it.each(each)('%s ends in "solved" with the right moves', async (_id, p) => {
    const at = sit(p);
    expect(at.s.goal).toBeGreaterThan(0);
    await solve(at);
    expect(at.table.actions).toEqual(p.line.slice(0, p.ask));
    expect(at.s.found.value).toBe(at.s.goal);
    expect(at.s.misses.value).toBe(0);
    expect(solved.value[p.id]).toMatchObject({ tries: 1, help: 0 });
  });

  it('lets the solver go on while the last stone of the answer still falls', async () => {
    const p = PUZZLES.find((p) => sit(p).s.goal > 2)!;
    // Stones land when they are told to.
    const falling: (() => void)[] = [];
    const land = () => falling.splice(0).forEach((f) => f());
    const table = new Table({ ...stage(), play: () => new Promise<void>((r) => falling.push(r)) } as unknown as Stage, new Engine(wasm));
    const s = new Solve(table, thinker(), new Engine(wasm), p, { day: null, auto: false, pace: 0 });
    s.open();
    const mine = s.turns.filter((t) => t.side === p.side && t.from < p.ask);
    for (const t of mine) {
      await vi.waitFor(() => {
        if (table.at.value < t.from) land();
        expect(table.at.value).toBe(t.from);
      });
      expect(table.moving.value).toBe(t !== mine[0]);
      for (const a of p.line.slice(t.from, Math.min(t.to, p.ask))) hand(table, a);
    }
    await vi.waitFor(() => {
      land();
      expect(s.state.value).toBe('solved');
    });
    expect(s.misses.value).toBe(0);
  });

  it('plays the rest of the line by itself, and lets one step through it', async () => {
    const p = PUZZLES.find((p) => p.line.length > p.ask)!;
    const at = sit(p, { auto: true });
    await solve(at);
    const idea = after(at.s);
    await vi.waitFor(() => expect(at.table.actions).toEqual(p.line));
    // What it was about is said once more when nothing is left to watch.
    await vi.waitFor(() => expect(at.s.through.value).toBe(true));
    expect(after(at.s)).toBe(idea);
    await at.s.step(-1);
    expect(at.table.at.value).toBe(at.s.turns.at(-1)!.from);
    await at.s.step(1);
    expect(at.table.actions).toEqual(p.line);
  });

  // One of every kind is enough: each wrong move is thought about for real.
  const kinds = PUZZLES.filter((p, i) => i === PUZZLES.findIndex((x) => x.rule === p.rule && x.theme === p.theme));
  it.each(kinds.map((p) => [p.id, p.theme, p] as const))('%s (%s): a wrong move is answered and taken back', async (_id, _theme, p) => {
    const ai = thinker();
    const at = sit(p, { ai });
    await until(at.s, 'ask');
    const worst = ai.worst(at.table.position, p.line[0]);
    hand(at.table, worst);
    // Whatever that move earned is taken first.
    while (at.s.state.value === 'ask' && at.table.view.value.pending && at.s.stray.value) {
      await vi.waitFor(() => expect(at.table.moving.value).toBe(false));
      hand(at.table, at.table.options.find((a) => a !== p.line[at.table.at.value])!);
    }
    await until(at.s, 'spoil');
    expect(at.s.why.value!.mine.side).toBe(p.side);
    expect(at.s.why.value!.theirs?.side).not.toBe(p.side);
    // Where even the worst move is a good one, nobody is blamed for it.
    const tries = at.s.why.value!.near ? 0 : 1;
    await until(at.s, 'ask');
    expect(promptOf(at.s).small).toMatch(/\S/);
    expect(at.table.actions).toEqual([]);
    expect(tried.value[p.id]).toEqual(tries ? { tries, help: 0 } : undefined);
    await solve(at);
    expect(solved.value[p.id].tries).toBe(tries + 1);
    expect(tried.value).toEqual({});
  });

  it('accepts a different move that is just as good', async () => {
    // An engine that finds everything equal, and a puzzle in which nothing has to be gained.
    const even: Ai = { ...thinker(), analyse: async () => ({ moves: [0, 1].map((action) => ({ action, score: 0, depth: 1 })), line: [], depth: 1, nodes: 0 }) };
    const p = PUZZLES.find((p) => !p.wins && p.net < 1)!;
    const at = sit(p, { ai: even });
    await until(at.s, 'ask');
    hand(at.table, at.table.options.find((a) => a !== p.line[0])!);
    while (at.s.state.value !== 'solved') {
      await vi.waitFor(() => expect(at.table.moving.value).toBe(false));
      if (at.s.state.value === 'ask') hand(at.table, at.table.options[0]);
      await new Promise((r) => setTimeout(r));
    }
    expect(at.s.own.value).toBe(true);
    await at.s.step(1);
    expect(at.table.actions[0]).toBe(p.line[0]);
  });

  it('does not hold a good move against anybody, though it is not the answer', async () => {
    // An engine that likes the book best, but whatever else is tried nearly as much. Scores are those of the side to move.
    const p = PUZZLES.find((p) => p.wins && kindOf(p.line[0]) === MOVE)!;
    const kind: Ai = { ...thinker(), analyse: async () => ({ moves: [{ action: 0, score: -500, depth: 1 }], line: [], depth: 1, nodes: 0 }) };
    const at = sit(p, { ai: kind });
    await until(at.s, 'ask');
    const quiet = at.table.options.filter((a) => a !== p.line[0]).find((a) => {
      const e = new Engine(wasm);
      e.setRule(presetById(p.rule)!.engine);
      e.load(p.start);
      return e.gain(a) === 0;
    })!;
    hand(at.table, quiet);
    await until(at.s, 'spoil');
    expect(at.s.why.value).toMatchObject({ near: true, theirs: null });
    await until(at.s, 'ask');
    expect(at.table.actions).toEqual([]);
    expect(at.s.misses.value).toBe(0);
    await solve(at);
    expect(solved.value[p.id].tries).toBe(1);
  });

  it('does not mind in which order stones are taken', async () => {
    // The stone from the third row completes two squares at once.
    const cells = [1, 1, 1, 2, 0, 1, 0, 1, 0, 2, 0, 1, 0, 0, 0, 0, 0, 2, 0, 2, 2, 0, 0, 0, 0];
    const p: Puzzle = {
      id: 'made-up',
      rule: 'wufang',
      start: makePosition(cells, { side: 0 }),
      side: 0,
      line: [mkMove(11, 6), TAKE | 3, TAKE | 9],
      ask: 3,
      wins: false,
      net: 2,
      level: 1,
      theme: 'double',
    };
    const at = sit(p);
    expect(at.s.turns).toMatchObject([{ shapes: [{ kind: 'square' }, { kind: 'square' }], took: 2 }]);
    for (const a of [p.line[0], p.line[2], p.line[1]]) {
      await vi.waitFor(() => expect(at.table.moving.value).toBe(false));
      hand(at.table, a);
    }
    await until(at.s, 'solved');
    expect(at.s.misses.value).toBe(0);
    expect(at.s.own.value).toBe(false);
  });

  it('gives hints in two sizes and remembers them', async () => {
    // With three moves or fewer there would be nothing left to find after the first.
    const p = PUZZLES.find((p) => kindOf(p.line[0]) === MOVE && sit(p).table.options.length > 3)!;
    const at = sit(p);
    await until(at.s, 'ask');
    at.s.hint();
    expect(at.table.extra.value).toEqual([{ kind: 'ring', p: fromOf(p.line[0]) }]);
    at.s.hint();
    expect(at.table.extra.value.map((m) => m.p)).toEqual([fromOf(p.line[0]), toOf(p.line[0])]);
    expect(at.s.canHint).toBe(false);
    await solve(at);
    expect(solved.value[p.id].help).toBe(2);
  });

  it('points out three stones when one is to be taken, and leaves no trace of it', async () => {
    const p = PUZZLES.find((p) => kindOf(p.line[0]) === TAKE && sit(p).table.options.length > 3)!;
    const at = sit(p);
    await until(at.s, 'ask');
    at.s.hint();
    const shown = at.table.extra.value.map((m) => m.p);
    expect(shown).toHaveLength(3);
    expect(shown).toContain(toOf(p.line[0]));
    expect(at.table.help.value).toBe(false);
    hand(at.table, p.line[0]);
    expect(at.table.help.value).toBe(true);
    at.s.stop();
    expect(at.table.help.value).toBe(true);
  });

  it('is found again as it was left', async () => {
    const p = PUZZLES.find((p) => p.ask > 3)!;
    const at = sit(p);
    await until(at.s, 'ask');
    hand(at.table, p.line[0]);
    // The page goes away while the answer is on its way.
    at.s.stop();
    at.table.open(presetById(p.rule)!.engine);
    at.s.open();
    expect(at.s.state.value).toBe('ask');
    expect(at.table.view.value.side).toBe(p.side);
    expect(at.table.actions).toEqual(p.line.slice(0, at.table.at.value));
    expect(at.table.at.value).toBeGreaterThan(0);
    await solve(at);
  });

  it('is solved, though somebody left while the last stone was still falling', () => {
    const p = PUZZLES.find((p) => p.ask === 1)!;
    const at = sit(p);
    hand(at.table, p.line[0]);
    at.s.stop();
    at.table.open(presetById(p.rule)!.engine);
    at.s.open();
    expect(at.s.state.value).toBe('solved');
    expect(at.s.found.value).toBe(at.s.goal);
    expect(at.table.actions).toEqual(p.line.slice(0, p.ask));
  });

  it('shows the way from where the board is, though an answer was still to come', async () => {
    const p = PUZZLES.find((p) => sit(p).s.goal > 1 && !(p.line[1] & TAKE))!;
    const at = sit(p);
    hand(at.table, p.line[0]);
    expect(at.table.at.value).toBe(1);
    at.s.show();
    for (let n = 1; n < p.line.length; n = at.table.at.value) {
      await at.s.step(1);
      expect(at.table.at.value).toBeGreaterThan(n);
    }
    expect(at.table.actions).toEqual(p.line);
  });

  it('knows what the book is worth, also when it was asked for the answer before', async () => {
    // An engine that finds everything equal, needs a moment for it, and stops when it is told to.
    const even: Ai = {
      ...thinker(),
      async analyse(_, { signal }) {
        await new Promise((r) => setTimeout(r));
        signal?.throwIfAborted();
        return { moves: [0, 1].map((action) => ({ action, score: 0, depth: 1 })), line: [], depth: 1, nodes: 0 };
      },
    };
    const p = PUZZLES.find((p) => !p.wins && p.net < 1)!;
    const at = sit(p, { ai: even });
    at.s.show();
    at.s.again();
    hand(at.table, at.table.options.find((a) => a !== p.line[0])!);
    while (at.s.state.value !== 'solved') {
      expect(at.s.state.value).not.toBe('spoil');
      if (at.s.state.value === 'ask' && !at.table.moving.value) hand(at.table, at.table.options[0]);
      await new Promise((r) => setTimeout(r));
    }
    expect(at.s.own.value).toBe(true);
  });
});

describe('the puzzle of the day', () => {
  const monday = dayOf(new Date(2026, 11, 21));

  it('is the same however the collection is sorted, and goes by the calendar on the wall', () => {
    expect((monday + 3) % 7).toBe(0);
    expect(dayOf(new Date(2026, 11, 21, 23, 59))).toBe(monday);
    for (let d = monday; d < monday + 30; d++) expect(puzzleOf(d, [...PUZZLES].reverse())).toBe(puzzleOf(d, PUZZLES));
  });

  it('is one of the small board until somebody has learnt the big one', async () => {
    const days = Array.from({ length: 30 }, (_, i) => monday + i);
    const rules = () => new Set(days.map((d) => puzzleFor(d, PUZZLES).rule));
    expect([...rules()]).toEqual(['wufang']);
    const first = puzzleFor(monday, PUZZLES);
    await solve(sit(first, { day: monday }));
    // The first lesson on the big board.
    const { id } = LESSONS.find((l) => l.rule === 'qifang')!;
    learned.value = { [id]: true };
    expect(rules()).toEqual(new Set(['wufang', 'qifang']));
    expect(puzzleFor(monday, PUZZLES)).toBe(first);
  });

  it('gets harder through the week, and does not repeat itself while it can', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ ...PUZZLES[0], id: `x-${i}`, level: ((i % 5) + 1) as Puzzle['level'] }));
    const week = Array.from({ length: 7 }, (_, i) => puzzleOf(monday + i, many).level);
    expect(week).toEqual([...week].sort());
    expect([week[0], week[6]]).toEqual([1, 5]);
    const shown = Array.from({ length: 7 * 30 }, (_, i) => puzzleOf(monday + i, many).id);
    expect(new Set(shown).size).toBe(shown.length);
  });

  it('counts the days in a row', async () => {
    const p = PUZZLES[0];
    for (const [day, run] of [[monday, 1], [monday, 1], [monday + 1, 2], [monday + 2, 3], [monday + 4, 1]]) {
      await solve(sit(p, { day }));
      expect(runOn(day)).toBe(run);
    }
    expect(runOn(monday + 5)).toBe(1);
    expect(runOn(monday + 6)).toBe(0);
    expect(daily.value.best).toBe(3);
  });

  it('can be made up for later, which changes nothing about the days in a row', async () => {
    const today = monday + 9;
    // What 1.0 left behind.
    daily.value = { last: today - 1, run: 2, best: 4, id: 'wufang-x' };
    const missed = puzzleFor(monday, PUZZLES);
    await solve(sit(missed, { day: monday, late: true }));
    expect(daily.value).toEqual({ last: today - 1, run: 2, best: 4, days: { [today - 1]: 'wufang-x', [monday]: missed.id } });
    expect(runOn(today)).toBe(2);
    await solve(sit(PUZZLES[1], { day: today }));
    expect(daily.value).toMatchObject({ last: today, run: 3, best: 4 });
    // It stays that day's, whatever they learn after it.
    learned.value = { [LESSONS.find((l) => l.rule === 'qifang')!.id]: true };
    expect([monday, today].map((d) => puzzleFor(d, PUZZLES))).toEqual([missed, PUZZLES[1]]);
  });
});

describe('what comes next', () => {
  const [a] = PUZZLES;
  const at = +new Date(2026, 11, 21, 20);

  it('starts easy, with the rules the player knows, and climbs with success', () => {
    const first = nextFor(PUZZLES, a.rule)!;
    expect([first.rule, first.level]).toEqual([a.rule, 1]);
    solved.value = Object.fromEntries(PUZZLES.slice(0, 3).map((p, i) => [p.id, { tries: 1, at: at + i, help: 0 }]));
    const climbed = skill(PUZZLES);
    expect(climbed).toBeGreaterThan(1.5);
    solved.value = { ...solved.value, [PUZZLES[3].id]: { tries: 4, at: at + 9, help: 2 } };
    expect(skill(PUZZLES)).toBeLessThan(climbed);
  });

  it('comes to an end when everything is solved', () => {
    solved.value = Object.fromEntries(PUZZLES.map((p) => [p.id, { tries: 1, at, help: 0 }]));
    expect(nextFor(PUZZLES, a.rule)).toBeNull();
  });

  it('lets a cleaner go replace the old record, but not on the same day', () => {
    const old = { tries: 3, at, help: 2 };
    const clean = { tries: 1, at: at + 3_600_000, help: 0 };
    expect(better(old, clean)).toBe(old);
    expect(better(old, { ...clean, at: at + 24 * 3_600_000 }).help).toBe(0);
    expect(better(clean, { ...old, at: at + 48 * 3_600_000 })).toBe(clean);
  });
});
