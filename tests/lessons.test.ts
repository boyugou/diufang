import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { isPlan, LESSONS, MEANWHILE, MY_TURN, REMARKS } from '../src/content/lessons';
import type { Ai } from '../src/engine/ai';
import { END_FEW, Engine, fromOf, kindOf, MOVE, Phase, PLACE, TAKE, toOf } from '../src/engine/engine';
import { enter } from '../src/engine/levels';
import { presetById } from '../src/engine/rules';
import { Coach, Lesson, type Line, type Plan, Probe, readBoard, readMoves, readPoints } from '../src/game/lesson';
import { Match } from '../src/game/match';
import { Table } from '../src/game/table';
import type { Mark } from '../src/scene/marks';
import type { Stage } from '../src/scene/stage';
import { notate } from '../src/ui/words';

const wasm = new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url)));
const desk = new Engine(wasm);
const wufang = presetById('wufang')!.engine;

/** A board nobody looks at, where nothing takes any time. */
function sit() {
  const nothing = () => {};
  const stage = {
    near: false,
    time: { finish: nothing, wait: async () => {} },
    layout: { point: () => ({ distanceTo: () => 0 }) },
    play: async () => {},
    arrange: nothing,
    mark: nothing,
    untie: nothing,
    carry: nothing,
    putBack: nothing,
    refuse: nothing,
    hop: nothing,
    whole: nothing,
  } as unknown as Stage;
  return new Table(stage, new Engine(wasm));
}

/** Presses the points of an action, as a person would. */
function hand(t: Table, a: number) {
  for (const p of kindOf(a) === MOVE ? [fromOf(a), toOf(a)] : [toOf(a)]) {
    t.press(p);
    t.release(p);
  }
}

const settle = async (ready: () => boolean) => {
  for (let i = 0; i < 2000 && !ready(); i++) await Promise.resolve();
  expect(ready()).toBe(true);
};
const waiting = (l: Lesson) =>
  settle(() => {
    // Whoever has seen a game end in the middle of a lesson presses on.
    l.onward.value?.();
    return l.asking.value || l.done.value;
  });
const wants = (l: Lesson) => (l as unknown as { wants: number[] }).wants;
const plans = LESSONS.filter(isPlan);
const plan = (id: string) => plans.find((l) => l.id === id)!;

async function open(id: string) {
  const lesson = new Lesson(sit(), plan(id), desk);
  void lesson.go();
  await waiting(lesson);
  const rule = lesson.rule;
  return {
    lesson,
    table: lesson.table,
    rule,
    /** Plays moves as the learner, in the notation of the records. */
    async play(moves: string) {
      for (const a of readMoves(moves, rule)) {
        hand(lesson.table, a);
        await settle(() => !lesson.asking.value);
        await waiting(lesson);
      }
    },
    reason: (points: string) => {
      desk.setRule(rule);
      enter(desk, lesson.table.position);
      return [...new Set(readPoints(points, rule).map((p) => desk.reason(p)))];
    },
    now: () => new Probe(desk).at(rule, lesson.table.position),
  };
}

/** Plays a lesson again and again, until every wanted move has been made everywhere it is wanted. */
async function everyWay(p: Plan, visit: (gains: number[], table: Table) => void) {
  const table = sit();
  const path: { pick: number; of: number }[] = [];
  do {
    const lesson = new Lesson(table, p, desk);
    const gains: number[] = [];
    void lesson.go();
    for (let i = 0; ; i++) {
      await waiting(lesson);
      if (lesson.done.value) {
        visit(gains, table);
        break;
      }
      // It makes no difference in which order several stones are taken.
      const last = table.last.value;
      const taken = last?.side === 0 && kindOf(last.action) === TAKE ? toOf(last.action) : -1;
      const open = wants(lesson).filter((a) => toOf(a) > taken);
      if (!open.length) break;
      path[i] ??= { pick: 0, of: open.length };
      const a = open[path[i].pick];
      const n = table.length.value;
      hand(table, a);
      await settle(() => table.length.value === n + 1);
      expect(table.last.value).toMatchObject({ action: a, side: 0 });
      gains.push(table.last.value!.effect.gain);
      await settle(() => !lesson.asking.value);
    }
    lesson.stop();
    while (path.length && path.at(-1)!.pick === path.at(-1)!.of - 1) path.pop();
    if (path.length) path.at(-1)!.pick++;
  } while (path.length);
}

/** What each of the learner's moves takes. */
const GAINS: Record<string, number[]> = {
  square: [0, 0, 0, 1, 0],
  block: [0, 1, 0],
  loose: [1, 0],
  double: [2, 0, 0],
  exchange: [0, 0],
  move: [1, 0, 0],
  reopen: [0, 1, 0, 0, 1, 0],
  win: [1, 0, 0, 0],
  line: [0, 0, 3, 0, 0, 0],
  weigh: [0, 3, 0, 0, 0],
  shuttle: [1, 0, 3, 0, 0, 0, 1, 0],
};

describe('every lesson', () => {
  it.each(plans.map((p) => [p.id, p] as const))('%s goes on after a step back, wherever one is', async (_, p) => {
    const lesson = new Lesson(sit(), p, desk);
    const step = async () => {
      hand(lesson.table, wants(lesson)[0]);
      await settle(() => !lesson.asking.value);
      await waiting(lesson);
    };
    void lesson.go();
    await waiting(lesson);
    for (let i = 1; i <= p.tasks.length; i++) {
      await step();
      expect(lesson.at.value).toBe(i);
      lesson.back();
      await waiting(lesson);
      expect(lesson.at.value).toBe(i - 1);
      await step();
      expect(lesson.at.value).toBe(i);
    }
  });

  it.each(plans.map((p) => [p.id, p] as const))('%s comes out as told, whichever of the wanted moves are made', async (id, p) => {
    expect(p.tasks[0].lay).toBeDefined();
    await everyWay(p, (gains, table) => {
      expect(gains).toEqual(GAINS[id]);
      const v = table.view.value;
      const end = { win: END_FEW, shuttle: END_FEW }[id];
      if (end) expect([v.phase, v.winner, v.end]).toEqual([Phase.Over, 0, end]);
      else expect(v.phase).not.toBe(Phase.Over);
    });
  });

  it.each(plans.map((p) => [p.id, p] as const))('%s has a word for every other move, and takes it back', async (_id, p) => {
    const lesson = new Lesson(sit(), p, desk);
    const { table } = lesson;
    void lesson.go();
    for (;;) {
      await waiting(lesson);
      if (lesson.done.value) break;
      const others = table.options.filter((a) => !wants(lesson).includes(a));
      const n = table.length.value;
      for (const a of others) {
        lesson.word.value = null;
        hand(table, a);
        expect(table.length.value).toBe(n);
        expect(lesson.word.value, notate([a], lesson.rule)).not.toBeNull();
        const shown = table.extra.value.map((m) => m.p);
        expect(shown.some((q) => wants(lesson).some((w) => toOf(w) === q))).toBe(true);
      }
      hand(table, wants(lesson)[0]);
      await settle(() => !lesson.asking.value);
    }
  });

  it.each(plans.map((p) => [p.id, p] as const))('%s can be taken back step by step', async (_id, p) => {
    const lesson = new Lesson(sit(), p, desk);
    const { table } = lesson;
    const seen: string[] = [];
    const look = () => JSON.stringify([lesson.at.value, [...table.view.value.cells], table.view.value.pending]);
    void lesson.go();
    for (;;) {
      await waiting(lesson);
      if (lesson.done.value) break;
      seen.push(look());
      // A thread goes only around what is really there.
      const tie = lesson.task!.tie;
      if (tie) {
        desk.setRule(lesson.rule);
        enter(desk, table.position);
        const formed = [0, 1].flatMap((s) => desk.formed(s as 0 | 1));
        expect(formed).toEqual(expect.arrayContaining(readPoints(tie, lesson.rule)));
      }
      hand(table, wants(lesson)[0]);
      await settle(() => !lesson.asking.value);
    }
    for (const was of seen.reverse()) {
      lesson.back();
      await waiting(lesson);
      // A board that answers what you did may be answered in another way, but it asks the same thing.
      expect(look()).toBe(was);
    }
  });

  it.each(plans.map((p) => [p.id, p] as const))('%s goes on where it was left, on another day', async (_id, p) => {
    const look = (l: Lesson) => JSON.stringify([l.at.value, l.said.value, [...l.table.view.value.cells], l.table.view.value.pending]);
    const first = new Lesson(sit(), p, desk);
    void first.go();
    for (;;) {
      await waiting(first);
      if (first.done.value) break;
      if (first.at.value) {
        const second = new Lesson(sit(), p, desk);
        void second.resume(JSON.parse(JSON.stringify(first.place)));
        await waiting(second);
        expect(look(second)).toBe(look(first));
        second.back();
        await waiting(second);
        expect(second.at.value).toBe(first.at.value - 1);
        second.stop();
      }
      hand(first.table, wants(first)[0]);
      await settle(() => !first.asking.value);
    }
  });

  it('takes your next stone while the last of his is still on its way', async () => {
    const table = sit();
    const falling: (() => void)[] = [];
    table.stage.play = () => new Promise((land) => falling.push(land));
    const land = () => falling.splice(0).forEach((f) => f());
    const lesson = new Lesson(table, plan('square'), desk);
    void lesson.go();
    await settle(() => lesson.asking.value);
    hand(table, wants(lesson)[0]);
    for (let i = 1; i < 4; i++) {
      await settle(() => table.length.value === 2 * i - 1);
      land();
      await settle(() => table.length.value === 2 * i);
      expect([table.moving.value, lesson.asking.value]).toEqual([true, false]);
      const corners = (plan('square').tasks[i].want as (p: Probe) => string)(new Probe(desk).at(lesson.rule, table.position));
      hand(table, readMoves(corners, lesson.rule)[0]);
      land();
    }
    await settle(() => table.length.value === 7);
    expect(table.last.value!.effect.shapes).toHaveLength(1);
    // The stone he gives up as well, and not twice.
    const [taken] = table.options;
    hand(table, taken);
    hand(table, taken);
    land();
    await settle(() => table.length.value === 8);
    expect(kindOf(table.last.value!.action)).toBe(TAKE);
  });

  it('shows boards that can exist', () => {
    for (const l of LESSONS) {
      const r = presetById(l.rule)!.engine;
      const cells = [...l.picture.replaceAll('/', '')];
      expect(cells.length, l.id).toBe(r.rows * r.cols);
      for (const side of [0, 1]) expect(cells.filter((c) => c === 'ab'[side]).length, l.id).toBeLessThanOrEqual(r.hand[side]);
      desk.setRule(r);
      desk.load(readBoard(l.picture, r, Phase.Move).start);
      const formed = [0, 1].flatMap((s) => desk.formed(s as 0 | 1));
      for (const t of l.ties) for (const p of readPoints(t, r)) expect(formed, l.id).toContain(p);
      if (!l.way) continue;
      expect(desk.actions(), l.id).toContain(readMoves(l.way, r)[0]);
    }
  });
});

describe('what the lessons say is so', () => {
  it('square: a dead stone keeps its point', async () => {
    const { play, table, reason, lesson } = await open('square');
    await play('c3 b3 b2 c2');
    const taken = notate([PLACE | toOf(wants(lesson)[0])], wufang);
    await play(`x${taken}`);
    void table.act(readMoves('e3', wufang)[0]);
    expect(table.view.value.side).toBe(0);
    expect(reason(taken)).toEqual(['dead']);
  });

  it('block: he needs one more, until the right stone is gone', async () => {
    const { play, now, rule, table } = await open('block');
    const first = now().threats();
    expect(first.map((a) => notate([a], rule))).toEqual(['c3']);
    await play('c3');
    expect(now().threats()).toHaveLength(1);
    await play('d2');
    const { start, actions } = table.position;
    const after = (take: string) => new Probe(desk).at(rule, { start, actions: [...actions, ...readMoves(take, rule)] }).gains();
    expect(after('xb3')).toHaveLength(1);
    for (const take of ['xc5', 'xb4', 'xc4']) expect(after(take)).toHaveLength(0);
  });

  it('loose: the four in the square are safe, and he says why', async () => {
    const { play, reason, table, lesson, rule } = await open('loose');
    await play('b1');
    expect(reason('d5 e5 d4 e4')).toEqual(['formed']);
    expect(table.options).toEqual(readMoves('xc3', rule));
    hand(table, readMoves('xd5', rule)[0]);
    expect(table.note.value).toMatchObject({ t: 'refused', why: 'formed' });
    expect(lesson.task!.why!.formed).toBeDefined();
  });

  it('exchange: one point is left, the dead go, and squares are safe', async () => {
    const { play, reason, table } = await open('exchange');
    expect(table.options).toHaveLength(1);
    expect(table.view.value.phase).toBe(Phase.Place);
    await play(notate([table.options[0]], wufang));
    expect([...table.view.value.cells]).not.toContain(3);
    expect(table.view.value.phase).toBe(Phase.Press);
    expect(reason('c2 d2 c1 d1')).toEqual(['formed']);
    await play('xa5');
    expect(table.view.value).toMatchObject({ phase: Phase.Move, side: 1 });
  });

  it('move: he can slide in somewhere, and one stone can stop him', async () => {
    for (const take of ['xd5', 'xd4', 'xe4', 'xd2', 'xe2', 'xe1']) {
      const { play, now, lesson } = await open('move');
      await play(`c5-c2 ${take}`);
      expect(now().threats()).toHaveLength(1);
      expect(now().gains()).toHaveLength(0);
      expect(wants(lesson)).toHaveLength(1);
    }
  });

  it('reopen: one corner lets him in, the others do not', async () => {
    // The same square may be closed again and again.
    expect(wufang.repeat).toBe(0);
    const { play, now, lesson, rule, table } = await open('reopen');
    expect(now().gains()).toHaveLength(0);
    await play('b1-a1 a1-b1');
    await play(notate([table.options[0]], rule));
    const names = wants(lesson).map((a) => notate([a], rule));
    expect(names.length).toBeGreaterThan(0);
    expect(names.some((n) => n.startsWith('b2'))).toBe(false);
    expect(table.options.some((a) => notate([a], rule).startsWith('b2'))).toBe(true);
  });

  it('win: four are left, then three; then four with nowhere to go, and so another exchange', async () => {
    expect(wufang).toMatchObject({ loseBelow: 4, stuck: 2, quiet: 20, quietResult: 2 });
    const { play, table, lesson } = await open('win');
    expect(table.view.value.stones[1]).toBe(4);
    hand(table, wants(lesson)[0]);
    await settle(() => !lesson.asking.value);
    await waiting(lesson);
    expect(table.options).toHaveLength(4);
    const over: number[] = [];
    const watch = table.view.subscribe((v) => void (v.phase === Phase.Over && over.push(v.end, v.stones[1])));
    await play(notate([table.options[0]], wufang));
    expect(over).toEqual([END_FEW, 3]);
    await play('d3-b3');
    await waiting(lesson);
    expect(table.view.value).toMatchObject({ phase: Phase.Press, again: true, side: 0, stones: [5, 4] });
    expect(table.options).toHaveLength(4);
    await play(notate([table.options[0]], wufang));
    expect(over.slice(2)).toEqual([END_FEW, 3]);
    watch();
  });

  it('square: a stone let go between the points is told where to go', async () => {
    const { table, lesson } = await open('square');
    table.press(-1);
    table.release(-1);
    expect(table.note.value).toEqual({ t: 'missed' });
    expect(table.length.value).toBe(0);
    expect(lesson.task!.why!.missed).toBeDefined();
  });

  it('line: the first stone goes in the centre and nowhere else', async () => {
    const { table, reason } = await open('line');
    expect(table.options.map((a) => notate([a], presetById('qifang')!.engine))).toEqual(['d4']);
    expect(reason('a1 c4 g7')).toEqual(['centre']);
  });

  it('weigh: a square is worth one stone and the line three', async () => {
    const { now, rule } = await open('weigh');
    const threats = now().threats();
    expect(threats.map((a) => notate([a], rule)).sort()).toEqual(['c5', 'd2']);
    expect(now().gains()).toHaveLength(0);
  });

  it('shuttle: he is down to four before the last trip', async () => {
    const { lesson, table } = await open('shuttle');
    while (lesson.at.value < 6) {
      hand(table, wants(lesson)[0]);
      await settle(() => !lesson.asking.value);
      await waiting(lesson);
    }
    expect(table.view.value.stones[1]).toBe(4);
  });
});

it('says everything in both languages, calmly', () => {
  const lines: [string, Line][] = [['my turn', MY_TURN], ['meanwhile', MEANWHILE], ...Object.entries(REMARKS)];
  for (const l of LESSONS) {
    for (const t of [l.title, l.about]) expect(t.zh && t.en, l.id).toBeTruthy();
    if (!isPlan(l)) continue;
    lines.push([l.id, l.done]);
    for (const t of l.tasks) {
      lines.push([l.id, t]);
      if (t.aside) lines.push([l.id, t.aside]);
      for (const move of ['b2-b3', 'c3']) if (t.not) lines.push([l.id, typeof t.not === 'function' ? t.not(move) : t.not]);
      for (const w of Object.values(t.why ?? {})) lines.push([l.id, w]);
    }
  }
  for (const [id, { big, small }] of lines) {
    expect(big.zh && big.en, id).toBeTruthy();
    expect(!small.zh === !small.en, `${id}: ${big.zh}`).toBe(true);
    const all = [big.zh, big.en, small.zh, small.en].join(' ');
    expect(all, id).not.toMatch(/[!！—–"]|'/);
    expect(big.zh + small.zh, id).not.toMatch(/[a-z,.;:?]/i);
    expect(big.en + small.en, id).not.toMatch(/[\u3000-\u9fff\uff00-\uffef]/);
    // One line above and at most two below, on a phone as well.
    expect([...big.zh].length, big.zh).toBeLessThanOrEqual(12);
    expect(big.en.length, big.en).toBeLessThanOrEqual(30);
    expect([...small.zh].length, small.zh).toBeLessThanOrEqual(36);
    expect(small.en.length, small.en).toBeLessThanOrEqual(88);
    // One sentence goes without its full stop, as on the other pages. The last words of a game follow another sentence.
    if (id === 'won' || id === 'lost' || id === 'drawn') continue;
    for (const s of [small.zh, small.en]) {
      const several = s.split(/[。？.?]/).filter((x) => x.trim()).length > 1;
      expect(/[。.]$/.test(s), s).toBe(several && !/[？?]$/.test(s));
    }
  }
});

describe('beside the first game', () => {
  /** A child who plays what is written down. */
  function game(his: string) {
    const table = sit();
    const script = readMoves(his, wufang);
    const ai = {
      setRule: async () => {},
      analyse: () => new Promise(() => {}),
      choose: () => (script.length ? Promise.resolve({ moves: [{ action: script.shift()! }] }) : new Promise(() => {})),
    } as unknown as Ai;
    const seats: Match['setup']['seats'] = [{ kind: 'human' }, { kind: 'ai', level: 1 }];
    const match = new Match(table, { ruleId: 'wufang', rule: wufang, seats, clock: null }, ai, null, true);
    match.begin();
    const coach = new Coach(match, desk);
    const mine = async (move: string) => {
      hand(table, readMoves(move, wufang)[0]);
      await settle(() => table.last.value!.side === 0 && !table.moving.value);
      for (let i = 0; i < 50; i++) await Promise.resolve();
    };
    return { table, match, coach, mine };
  }
  const points = (marks: Mark[], kind: string) => marks.flatMap((m) => (m.kind === kind ? [notate([m.p], wufang)] : [])).sort();

  it('stops you when you overlook a square, and gives the move back', async () => {
    const { table, match, coach, mine } = game('a5 b5 a4 e5');
    expect(coach.said.value).toBe('begin');
    await mine('c3');
    await mine('e1');
    await mine('e3');
    await settle(() => table.last.value!.side === 1);
    // Three of the child's stones are waiting for b4.
    await mine('a1');
    expect(coach.said.value).toBe('slip');
    expect(match.paused.value).toBe(true);
    expect(points(table.extra.value, 'red')).toEqual(['a4', 'a5', 'b5']);
    expect(points(table.extra.value, 'hint')).toEqual(['b4']);
    const n = table.length.value;
    coach.undo();
    expect(table.length.value).toBe(n - 1);
    expect(coach.said.value).toBe('again');
    expect(match.paused.value).toBe(false);
    await mine('b4');
    expect(coach.asking.value).toBe(false);
  });

  it('says what the exchange is about, and then how to move', async () => {
    const { table, match, coach, mine } = game('a5 a4 d4 a3 d3 b4 d2 e3 c2 d1 c1 xc3 e1 xc4 d3-d4');
    // A match that has been stopped looks up again only after a while.
    const until = (ready: () => boolean) => vi.waitFor(() => expect(ready()).toBe(true), { interval: 5 });
    const yours = () => table.view.value.side === 0 && !table.moving.value;
    for (const move of 'b5 d5 e5 e4 b3 c3 c5 b2 e2 a1 a2 b1 xd4 c4'.split(' ')) {
      await until(yours);
      await mine(move);
      if (match.paused.value) coach.leave();
    }
    await until(() => yours() && table.view.value.phase === Phase.Press);
    await until(() => coach.said.value === 'press');
    await mine('xa5');
    await until(() => yours() && table.view.value.phase === Phase.Move);
    await until(() => coach.said.value === 'move' || coach.said.value === 'slide');
  });

  it('points out your first square, and is glad with you', async () => {
    const { table, coach, mine } = game('a5 e5 e1 a4');
    await mine('c3');
    await mine('c2');
    await mine('b3');
    await settle(() => table.last.value!.side === 1);
    expect(coach.said.value).toBe('chance');
    await mine('b2');
    expect(table.view.value.pending).toBe(1);
    // He has no three together, so none of his is more pressing than another.
    expect(coach.said.value).toBe('first');
  });

  it('does not say that any stone will do while a square of his is safe', async () => {
    const { table, coach, mine } = game('a5 b5 a4 b4 xe5 e3 b1');
    for (const move of ['c2', 'd2', 'e5']) await mine(move);
    await settle(() => table.last.value!.side === 1);
    await mine('a1');
    expect(coach.said.value).toBe('slip');
    coach.leave();
    await vi.waitFor(() => expect(table.actions).toHaveLength(9), { interval: 5 });
    expect(coach.said.value).toBe('his');
    await mine('e1');
    await vi.waitFor(() => expect(table.actions).toHaveLength(11), { interval: 5 });
    await mine('c1');
    await vi.waitFor(() => expect(table.actions).toHaveLength(13), { interval: 5 });
    await mine('d1');
    expect(table.options.map((a) => notate([a], wufang)).sort()).toEqual(['xb1', 'xe3']);
    expect(coach.said.value).toBeNull();
  });

  it('does not speak of one stone when the child takes two', async () => {
    const { table, coach, mine } = game('b5 b4 d5 d4 c4 c5 xa1 xe1');
    const heard: unknown[] = [];
    coach.said.subscribe((r) => void heard.push(r));
    for (const [i, move] of ['a1', 'e1', 'a3', 'e3', 'c1', 'e5'].entries()) {
      await mine(move);
      if (coach.asking.value) coach.leave();
      await vi.waitFor(() => expect(table.actions).toHaveLength(i < 5 ? 2 * i + 2 : 14), { interval: 5 });
    }
    expect(table.steps.value[11].effect.gain).toBe(2);
    expect(heard).not.toContain('his');
  });

  it('says no more about a move that you have taken back', async () => {
    const { match, coach, mine } = game('a5 e5 e1 a4 d5');
    const quiet = async () => {
      for (let i = 0; i < 50; i++) await Promise.resolve();
    };
    for (const move of ['c3', 'c2', 'b3']) await mine(move);
    await settle(() => coach.said.value === 'chance');
    await mine('b2');
    expect(coach.said.value).toBe('first');
    // The square is open again, and there is nothing to choose from.
    match.undo();
    await quiet();
    expect(coach.said.value).toBeNull();
    match.undo();
    await quiet();
    expect(coach.said.value).toBeNull();
  });

  it('tells you to break up three of his that are about to close', async () => {
    const { table, coach, mine } = game('a5 b5 a4 e5');
    for (const move of ['c3', 'c2', 'b3']) await mine(move);
    await settle(() => table.last.value!.side === 1);
    await mine('b2');
    expect(table.view.value.pending).toBe(1);
    expect(coach.said.value).toBe('square');
  });
});
