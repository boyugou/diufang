import { afterEach, expect, it, vi } from 'vitest';
import { PRESETS } from '../src/engine/rules';
import { keyOf, lotsOf, scored, whoIn } from '../src/game/book';
import { past, records, type GameRecord, type Seat } from '../src/game/store';
import { lang } from '../src/i18n';

const me: Seat = { kind: 'human' };
const kid: Seat = { kind: 'ai', level: 1 };
const wang: Seat = { kind: 'remote', name: '王二' };
const by = (name: string): Seat => ({ kind: 'human', name });
let n = 0;
const game = (seats: [Seat, Seat], winner: 0 | 1 | 2, more: Partial<GameRecord> = {}): GameRecord => ({
  id: String(++n), date: n, actions: [], left: [0, 0], hints: 0, undos: 0, result: { winner, how: 'few' },
  setup: { ruleId: 'wufang', rule: PRESETS[0].engine, seats, clock: null }, ...more,
});

it('sorts the games of a book by how they went, against whom, and by which rules', () => {
  const own = { ruleId: null, rule: PRESETS[1].engine, seats: [me, me] as [Seat, Seat], clock: null };
  const all = [
    game([me, kid], 0, { kept: true }),
    game([kid, me], 0),
    game([wang, me], 1),
    game([me, wang], 2, { result: { winner: 2, how: 'open' } }),
    game([kid, kid], 1),
    game([me, me], 0, { setup: own }),
    game([wang, me], 1, { foreign: true }),
  ];
  const lots = Object.fromEntries(lotsOf(all).flat().map((l) => [keyOf(l).trim(), l.games.map((g) => all.indexOf(g))]));
  expect(lots).toEqual({
    kept: [0],
    won: [0, 2],
    lost: [1],
    open: [3],
    'level 1': [0, 1],
    'friend 王二': [2, 3],
    two: [5],
    watched: [4],
    foreign: [6],
    'set wufang': [0, 1, 2, 3, 4, 6],
    set: [5],
  });
});

it('knows two at one device by their names, if they gave any', () => {
  const [li, dad] = [by('李四'), by('爸')];
  const all = [game([li, dad], 0), game([me, li], 1), game([wang, me], 0), game([by('王二'), dad], 0), game([dad, dad], 1), game([li, dad], 1, { foreign: true }), game([me, me], 0)];
  const lots = Object.fromEntries(lotsOf(all).flat().map((l) => [keyOf(l).trim(), l.games.map((g) => all.indexOf(g))]));
  expect(lots).toEqual({ lost: [2], two: [0, 1, 3, 4, 6], 'friend 李四': [0, 1], 'friend 爸': [0, 3], 'friend 王二': [2, 3], foreign: [5] });
  // Whoever was always there tells no two of these games apart.
  const names = (list: GameRecord[]) => lotsOf(list).flat().map((l) => keyOf(l).trim());
  expect(names([game([li, dad], 0), game([dad, li], 0), game([me, kid], 2)])).toEqual(['level 1', 'two']);
  expect(names([game([li, dad], 0), game([me, li], 0), game([me, kid], 2)])).toEqual(['level 1', 'friend 爸', 'two']);
});

it('leaves out what all games have in common', () => {
  const lots = lotsOf([game([me, kid], 0), game([me, kid], 1)]).flat();
  expect(lots.map((l) => l.t)).toEqual(['won', 'lost']);
});

const open = { winner: 2, how: 'open' } as const;

it('counts how it went with other people, by name', () => {
  const [li, dad, nobody]: Seat[] = [by('李四'), by('爸'), { kind: 'remote', name: '' }];
  n = 0;
  const all = [
    game([me, wang], 0),
    game([wang, me], 0),
    game([wang, me], 2),
    game([nobody, me], 1),
    game([li, dad], 0),
    game([dad, li], 2),
    game([me, li], 1),
    // Two people of the same name tell nobody apart, and neither do two without one.
    game([li, li], 0),
    game([me, me], 0),
    // The engine has a count of its own. What is not over, what began in the middle and what others played does not count.
    game([me, kid], 0),
    game([me, wang], 2, { result: open }),
    game([li, dad], 0, { start: [1] }),
    game([wang, me], 0, { foreign: true }),
    game([li, dad], 0, { foreign: true }),
  ];
  expect(scored(all)).toEqual({
    'far 王二': { won: 1, lost: 1, drawn: 1, at: 3 },
    'far ': { won: 1, lost: 0, drawn: 0, at: 4 },
    'here 李四': { won: 2, lost: 0, drawn: 1, at: 7 },
    'here 爸': { won: 0, lost: 1, drawn: 1, at: 6 },
  });
  expect(['far 王 二', 'far ', 'here far'].map(whoIn)).toEqual([{ far: true, name: '王 二' }, { far: true, name: '' }, { far: false, name: 'far' }]);
  const known = { 'far 王二': { won: 5, lost: 0, drawn: 0, at: 99 } };
  expect(scored(all.slice(0, 2), known)).toEqual({ 'far 王二': { won: 6, lost: 1, drawn: 0, at: 99 } });
  expect(known['far 王二'].won).toBe(5);
});

afterEach(() => {
  [records.value, past.value, lang.value] = [[], {}, 'zh'];
});
it('says first how it went with friends, or who is ahead at this screen, if the engine has nobody to tell of', async () => {
  // The words alone, without anything that needs a page.
  vi.doMock('../src/ui/kit', () => ({}));
  const { withoutEngine } = await import('../src/ui/story');
  const [li, dad] = [by('李四'), by('anne')];
  const told = (games: GameRecord[]) => {
    records.value = games;
    return (['zh', 'en'] as const).map((l) => ((lang.value = l), withoutEngine().big));
  };
  expect(told([])).toEqual(['还没跟机器交过手', 'No games against the computer yet']);
  expect(told([game([me, me], 0)])).toEqual(['还没跟机器交过手', 'No games against the computer yet']);
  expect(told([game([me, wang], 0)])).toEqual(['跟朋友头一盘就赢了', 'One game with a friend, one win']);
  expect(told([game([me, wang], 1)])).toEqual(['跟朋友下了 1 盘，还没赢过', 'No wins in 1 game with friends yet']);
  expect(told([game([me, wang], 0), game([wang, me], 1), game([li, dad], 0)])).toEqual(['跟朋友下了 2 盘，全赢了', 'Won all 2 with friends']);
  expect(told([game([me, wang], 0), game([wang, me], 0), game([wang, me], 2)])).toEqual(['跟朋友下的 3 盘里赢了 1 盘', '1 won out of 3 with friends']);
  expect(told([game([dad, li], 0), game([li, dad], 1), game([li, dad], 0)])).toEqual(['眼下anne赢得最多', 'anne has won the most']);
  expect(told([game([dad, li], 0), game([li, dad], 0)])).toEqual(['眼下不分高下', 'All square so far']);
  expect(told([game([dad, me], 0)])).toEqual(['anne赢了 1 盘', 'anne won 1 game']);
});
