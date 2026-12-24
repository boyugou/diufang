import { expect, it } from 'vitest';
import { PRESETS } from '../src/engine/rules';
import { keyOf, lotsOf } from '../src/game/book';
import type { GameRecord, Seat } from '../src/game/store';

const me: Seat = { kind: 'human' };
const kid: Seat = { kind: 'ai', level: 1 };
const wang: Seat = { kind: 'remote', name: '王二' };
let n = 0;
const game = (seats: [Seat, Seat], winner: 0 | 1 | 2, more: Partial<GameRecord> = {}): GameRecord => ({
  id: String(++n), date: 0, actions: [], left: [0, 0], hints: 0, undos: 0, result: { winner, how: 'few' },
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
  const by = (name: string): Seat => ({ kind: 'human', name });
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
