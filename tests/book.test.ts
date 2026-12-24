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

it('leaves out what all games have in common', () => {
  const lots = lotsOf([game([me, kid], 0), game([me, kid], 1)]).flat();
  expect(lots.map((l) => l.t)).toEqual(['won', 'lost']);
});
