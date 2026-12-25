import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Ai } from '../src/engine/ai';
import { Engine, makePosition, mkMove, Phase, TAKE, type Side } from '../src/engine/engine';
import { presetById } from '../src/engine/rules';
import { Match } from '../src/game/match';
import { settings, type Ending, type Seat } from '../src/game/store';
import { Table } from '../src/game/table';
import { lang, tr } from '../src/i18n';
import type { Stage } from '../src/scene/stage';
import { Announcer } from '../src/ui/grid';
import { called, endingText, outcome, promptFor, seatName, seatNote, versus, type Shown } from '../src/ui/words';

// Which key was pressed last is a matter for a real page.
vi.mock('../src/ui/keys', () => ({ byKey: () => false }));

const rule = presetById('wufang')!.engine;
const HERE: Seat = { kind: 'human' };
const WANG: Seat = { kind: 'human', name: '王二' };
const ANNE: Seat = { kind: 'human', name: 'anne' };
const KID: Seat = { kind: 'ai', level: 1 };
const HAND: Seat = { kind: 'ai', level: 4 };
const LI: Seat = { kind: 'remote', name: '李四' };
const FRIEND: Seat = { kind: 'remote', name: '' };
const SOMEBODY: Shown = { kind: 'somebody' };

const wasm = new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url)));
const ai = { setRule: async () => {}, analyse: () => new Promise(() => {}), choose: () => new Promise(() => {}) } as unknown as Ai;
beforeAll(() => void vi.stubGlobal('window', globalThis));
afterEach(() => {
  lang.value = 'zh';
  settings.value = { ...settings.value, pieces: 'stone' };
});

/** Everything that is said about who sits where, and about who has won: once for each side. */
function told(seats: [Shown, Shown]) {
  const setup = { ruleId: 'wufang', rule, seats, clock: null };
  const won = (winner: Side, how: Ending) => `${outcome({ result: { winner, how }, setup })}, ${endingText({ winner, how }, setup)}`;
  return [versus(seats), `${seatNote(seats, 0)}, ${seatNote(seats, 1)}`, won(0, 'resign'), won(1, 'stuck')];
}

describe('the two sides of a game', () => {
  it.each<[string, [Shown, Shown], zh: string[], en: string[]]>([
    ['two here', [HERE, HERE], ['石子对树枝', '先手, 后手', '石子赢了, 树枝认输了', '树枝赢了, 石子一步也走不动，撑死了'], ['Pebbles v. Twigs', 'First player, Second player', 'Pebbles won, Twigs resigned', 'Twigs won, Pebbles have not a single move left']],
    ['two here, both with a name', [WANG, ANNE], ['王二对anne', '先手, 后手', '王二赢了, anne认输了', 'anne赢了, 王二一步也走不动，撑死了'], ['王二 v. anne', 'First player, Second player', '王二 won, anne resigned', 'anne won, 王二 has not a single move left']],
    ['two here, the first with a name', [WANG, HERE], ['王二对树枝', '先手, 后手', '王二赢了, 树枝认输了', '树枝赢了, 王二一步也走不动，撑死了'], ['王二 v. Twigs', 'First player, Second player', '王二 won, Twigs resigned', 'Twigs won, 王二 has not a single move left']],
    ['two here, the second with a name', [HERE, ANNE], ['石子对anne', '先手, 后手', '石子赢了, anne认输了', 'anne赢了, 石子一步也走不动，撑死了'], ['Pebbles v. anne', 'First player, Second player', 'Pebbles won, anne resigned', 'anne won, Pebbles have not a single move left']],
    ['two here with one name', [WANG, WANG], ['石子对树枝', '先手, 后手', '石子赢了, 树枝认输了', '树枝赢了, 石子一步也走不动，撑死了'], ['Pebbles v. Twigs', 'First player, Second player', 'Pebbles won, Twigs resigned', 'Twigs won, Pebbles have not a single move left']],
    ['the engine', [HERE, KID], ['你对碎娃', '石子, 树枝', '你赢了, 碎娃认输了', '你输了, 你一步也走不动，撑死了'], ['You v. Kid', 'pebbles, twigs', 'You won, The Kid resigned', 'You lost, You have not a single move left']],
    ['the engine, which begins', [HAND, HERE], ['老把式对你', '石子, 树枝', '你输了, 你认输了', '你赢了, 老把式一步也走不动，撑死了'], ['Old Hand v. You', 'pebbles, twigs', 'You lost, You resigned', 'You won, The Old Hand has not a single move left']],
    // Beside the engine there is only one person, and that is you.
    ['the engine and a name', [WANG, KID], ['你对碎娃', '石子, 树枝', '你赢了, 碎娃认输了', '你输了, 你一步也走不动，撑死了'], ['You v. Kid', 'pebbles, twigs', 'You won, The Kid resigned', 'You lost, You have not a single move left']],
    ['two levels', [KID, HAND], ['碎娃对老把式', '石子, 树枝', '碎娃赢了, 老把式认输了', '老把式赢了, 碎娃一步也走不动，撑死了'], ['Kid v. Old Hand', 'pebbles, twigs', 'The Kid won, The Old Hand resigned', 'The Old Hand won, The Kid has not a single move left']],
    ['one level against itself', [KID, KID], ['石子对树枝', '碎娃, 碎娃', '石子赢了, 树枝认输了', '树枝赢了, 石子一步也走不动，撑死了'], ['Pebbles v. Twigs', 'Kid, Kid', 'Pebbles won, Twigs resigned', 'Twigs won, Pebbles have not a single move left']],
    ['a friend', [LI, HERE], ['李四对你', '石子, 树枝', '你输了, 你认输了', '你赢了, 李四一步也走不动，撑死了'], ['李四 v. You', 'pebbles, twigs', 'You lost, You resigned', 'You won, 李四 has not a single move left']],
    ['a friend without a name', [HERE, FRIEND], ['你对朋友', '石子, 树枝', '你赢了, 朋友认输了', '你输了, 你一步也走不动，撑死了'], ['You v. Your friend', 'pebbles, twigs', 'You won, Your friend resigned', 'You lost, You have not a single move left']],
    ['two from elsewhere, as older versions copied them in', [LI, FRIEND], ['李四对朋友', '石子, 树枝', '李四赢了, 朋友认输了', '朋友赢了, 李四一步也走不动，撑死了'], ['李四 v. Your friend', 'pebbles, twigs', '李四 won, Your friend resigned', 'Your friend won, 李四 has not a single move left']],
    ['somebody and the engine', [SOMEBODY, KID], ['朋友对碎娃', '石子, 树枝', '朋友赢了, 碎娃认输了', '碎娃赢了, 朋友一步也走不动，撑死了'], ['A friend v. Kid', 'pebbles, twigs', 'A friend won, The Kid resigned', 'The Kid won, A friend has not a single move left']],
    ['somebody and a friend of theirs', [LI, SOMEBODY], ['李四对朋友', '石子, 树枝', '李四赢了, 朋友认输了', '朋友赢了, 李四一步也走不动，撑死了'], ['李四 v. A friend', 'pebbles, twigs', '李四 won, A friend resigned', 'A friend won, 李四 has not a single move left']],
  ])('are called what they are: %s', (_, seats, zh, en) => {
    expect(told(seats)).toEqual(zh);
    lang.value = 'en';
    expect(told(seats)).toEqual(en);
  });

  it('agree with their verbs, whatever the stones are', () => {
    lang.value = 'en';
    const lost = (seats: [Shown, Shown], side: Side) => endingText({ winner: (1 - side) as Side, how: 'few' }, { ruleId: 'wufang', rule, seats, clock: null });
    settings.value = { ...settings.value, pieces: 'yunzi' };
    expect(lost([HERE, ANNE], 0)).toBe('Black has fewer than four stones left');
    expect(lost([HERE, ANNE], 1)).toBe('anne has fewer than four stones left');
    settings.value = { ...settings.value, pieces: 'date' };
    expect(lost([ANNE, HERE], 1)).toBe('Ginkgo nuts have fewer than four stones left');
    expect([seatName([ANNE, HERE], 0), seatName([ANNE, HERE], 1)]).toEqual(['anne', 'Ginkgo nuts']);
    expect(tr(called([ANNE, HERE], 1))).toBe('ginkgo nuts');
  });
});

/** A game on a board that nobody looks at, from the first stone or from a position that somebody has laid out. */
function sit(id: string, seats: [Seat, Seat], start?: number[], rule = presetById(id)!.engine) {
  const nothing = () => {};
  const stage = { near: false, time: { finish: nothing, wait: async () => {} }, layout: { point: () => ({ distanceTo: () => 0 }) }, play: async () => {} };
  for (const f of ['arrange', 'mark', 'untie', 'carry', 'putBack', 'refuse', 'hop', 'whole']) Object.assign(stage, { [f]: nothing });
  const setup = { ruleId: id, rule, seats, clock: null };
  const m = new Match(new Table(stage as unknown as Stage, new Engine(wasm)), setup, ai, start ? { setup, start, actions: [], left: [0, 0], hints: 0, undos: 0 } : null);
  m.begin();
  return m;
}
/** Plays such a game by lot, and has somebody listen before every action. */
async function listen(id: string, seats: [Seat, Seat], hear: (m: Match) => void, seed = 5) {
  const m = sit(id, seats);
  let k = seed;
  for (let i = 0; i < 400 && m.table.view.value.phase !== Phase.Over; i++) {
    hear(m);
    const { options } = m.table;
    m.play(options[(k = (k * 16807) % 2147483647) % options.length]);
    await m.settled;
  }
  m.close(false);
}

describe('a game of two at one screen', () => {
  /** All that the big line says from the first stone to the last. */
  async function heard(seats: [Seat, Seat]) {
    const all = new Set<string>();
    await listen('qifang', seats, (m) => {
      const { big, small } = promptFor(m);
      all.add(big).add(small);
    });
    return [...all];
  }

  it('says whose turn it is by their names, or by the stones of whoever has none', async () => {
    const turns = (all: string[], who: string) => all.filter((s) => s.includes(who));
    const zh = await heard([WANG, HERE]);
    expect(turns(zh, '王二')).toEqual(expect.arrayContaining(['该王二丢子', '王二：掐对家一子', '该王二走子']));
    expect(turns(zh, '树枝')).toEqual(expect.arrayContaining(['该树枝丢子', '树枝：掐对家一子', '该树枝走子']));
    expect(turns(zh, '石子')).toEqual([]);
    lang.value = 'en';
    const en = await heard([HERE, ANNE]);
    expect(turns(en, 'anne')).toEqual(expect.arrayContaining(['anne: place a stone', 'anne: take one stone', 'anne to move']));
    expect(turns(en, 'ebbles')).toEqual(expect.arrayContaining(['Pebbles: place a stone', 'Pebbles: take one stone', 'Pebbles to move']));
    expect(turns(en, 'wigs')).toEqual([]);
  });
});

describe('the exchange when all stones are placed', () => {
  /** What is said in it, to or of whoever takes, with the number of stones that this side was to be paid for its shapes. */
  async function exchange(id: string, seats: [Seat, Seat], seed: number) {
    const out: { side: Side; tallied: boolean; pending: number; big: string; small: string }[] = [];
    await listen(
      id,
      seats,
      (m) => {
        const { phase, side, pending, again } = m.table.view.value;
        if (phase !== Phase.Press || again) return;
        const tallied = m.table.steps.value.some((s) => s.side === side && s.phase === Phase.Place && s.effect.gain > 0);
        out.push({ side, tallied, pending, ...promptFor(m) });
      },
      seed,
    );
    return out;
  }

  it('speaks of a tally only to the side that has one', async () => {
    // By these rules a side without any still takes one stone, if the other has something to take for.
    const all = [];
    for (let seed = 1; seed < 60; seed++) all.push(...(await exchange('ningxia', [HERE, HERE], seed)));
    expect(new Set(all.map((x) => x.tallied))).toEqual(new Set([true, false]));
    for (const { tallied, small } of all) expect(small).toBe(tallied ? '丢子时记下的，这会儿一并掐' : '子丢满了。拣挨着自己子的掐，才有路走');
  });

  // The last stone put down may have been the other side's, and was not what is paid for now in any case.
  it('credits nobody with the last shape, whoever made it', async () => {
    const said = new Set<string>();
    for (const id of ['ningxia', 'yanan', 'xinjiang', 'wufang'])
      for (let seed = 1; seed < 12; seed++)
        for (const { side, tallied, pending, big, small } of await exchange(id, seed % 2 ? [HERE, HAND] : [LI, HERE], seed)) {
          if (side !== seed % 2) continue;
          expect(big).toBe(side ? '老把式在看棋' : '该李四了');
          if (id === 'wufang') expect(['逼子', expect.stringContaining('白成了')]).toContainEqual(small);
          else expect(small).toBe(tallied ? `要掐你${'零一两三四五六七八九十'[pending]}子` : '逼子');
          said.add(small);
        }
    expect(said.size).toBeGreaterThan(3);
  });
});

describe('which stones may be taken', () => {
  /** What stands below the big line when the player at this screen has just completed a square. */
  const small = (rows: string) => {
    const cells = [...rows.replace(/\s/g, '')].map((c) => (c === '.' ? 0 : +c));
    const m = sit('wufang', [HERE, HAND], [...makePosition(cells, { side: 0, phase: Phase.Move, pending: 1, placed: 25 })]);
    const { small } = promptFor(m);
    m.close(false);
    return small;
  };
  it('is loose ones first, and any once there are no others', () => {
    expect(small('11..2 11... ..... ...22 1..22')).toBe('对家还有散子，方里的子就掐不得');
    expect(small('11... 11... ..... ...22 1..22')).toBe('哪个子都能掐，方里的也不护');
  });
});

describe('a stone that has been surrounded while placing', () => {
  const small = async (placeMode: number) => {
    const m = sit('weifang', [HERE, HAND], undefined, { ...presetById('weifang')!.engine, placeMode });
    // a corner, and the two points beside it
    for (const p of [0, 1, 48, 7]) {
      m.play(p);
      await m.settled;
    }
    const { small } = promptFor(m);
    m.close(false);
    return small;
  };
  it('is gone, or lies there until all stones are placed', async () => {
    expect(await small(1)).toBe('老把式围死一子，提走了');
    expect(await small(2)).toBe('老把式围死一子');
    lang.value = 'en';
    expect(await small(1)).toBe('The Old Hand surrounded one stone and lifted it');
    expect(await small(2)).toBe('One stone surrounded for the Old Hand');
  });
});

describe('what is read aloud after a turn', () => {
  const aloud = (m: Match) => (Announcer({ table: m.table, seats: m.setup.seats }) as unknown as { props: { children: string } }).props.children;

  it('only counts the stones that are taken for this turn', async () => {
    const heard = new Set<string>();
    for (const id of ['ningxia', 'yanan', 'qifang'])
      for (let seed = 1; seed < 20; seed++)
        await listen(
          id,
          [HERE, HAND],
          (m) => {
            const last = m.table.last.value;
            const v = m.table.view.value;
            if (!last?.effect.gain) return;
            const more = v.side === last.side && v.phase === last.phase && v.pending > 0;
            const text = aloud(m);
            expect([text, /，掐.+子$/.test(text)]).toEqual([text, more]);
            heard.add(`${last.phase} ${v.phase} ${more}`);
          },
          seed,
        );
    // While placing, into the exchange, and while moving.
    expect([...heard].sort()).toEqual(['0 0 false', '0 0 true', '0 1 false', '2 2 true']);
  });

  it('does not take a stone that is given up for one that is taken', async () => {
    const cells = [...'.11....1......1.......11...122...122'].map((c) => (c === '.' ? 0 : +c));
    const m = sit('yanan', [HERE, HAND], [...makePosition(cells, { side: 0, phase: Phase.Move, placed: 36 })]);
    m.play(mkMove(14, 8));
    await m.settled;
    expect(m.table.view.value).toMatchObject({ side: 0, pending: 1, yielding: true });
    expect(aloud(m)).toBe('石子 c4 走到 c5，成了一方');
    m.play(TAKE | 22);
    await m.settled;
    expect(aloud(m)).toBe('第 1 手，石子让出 e3');
    lang.value = 'en';
    expect(aloud(m)).toBe('Turn 1, pebbles: e3 given up');
    m.close(false);
  });
});
