// The game book: what the games in it have in common.
import type { Level } from '../engine/ai';
import type { Side } from '../engine/engine';
import type { Game } from './notation';
import type { GameRecord } from './store';

/** The side of whoever looks at this screen, or null if they had no part in it, or both. */
export const meIn = ({ setup, foreign }: Pick<Game, 'setup' | 'foreign'>): Side | null => {
  const [a, b] = setup.seats.map((s) => s.kind === 'human');
  return foreign || a === b ? null : a ? 0 : 1;
};

/** What some games of the book have in common. */
export type Trait =
  | { t: 'kept' | 'won' | 'lost' | 'open' | 'two' | 'watched' | 'foreign' }
  | { t: 'level'; level: Level }
  | { t: 'friend'; name: string }
  | { t: 'set'; id: string | null };
export type Lot = Trait & { games: GameRecord[] };

/** The same text for the same trait. */
export const keyOf = (x: Trait) => [x.t, 'level' in x ? x.level : 'name' in x ? x.name : 'id' in x ? x.id : ''].join(' ');

function traitsOf(r: GameRecord): Trait[] {
  const { seats, ruleId } = r.setup;
  const { winner, how } = r.result;
  const me = meIn(r);
  const foe = me === null ? null : seats[1 - me];
  const all: Trait[] = [{ t: 'set', id: ruleId }];
  if (r.kept) all.push({ t: 'kept' });
  if (how === 'open') all.push({ t: 'open' });
  else if (me !== null && winner < 2) all.push({ t: winner === me ? 'won' : 'lost' });
  if (foe?.kind === 'ai') all.push({ t: 'level', level: foe.level });
  else if (foe?.kind === 'remote') all.push({ t: 'friend', name: foe.name });
  else if (r.foreign) all.push({ t: 'foreign' });
  else if (seats[0].kind !== 'human') all.push({ t: 'watched' });
  else {
    all.push({ t: 'two' });
    const names = seats.map((s) => (s.kind === 'human' && s.name) || '');
    if (names[0] !== names[1]) for (const name of names) if (name) all.push({ t: 'friend', name });
  }
  return all;
}

const GROUPS: Trait['t'][][] = [['kept', 'won', 'lost', 'open'], ['level', 'friend', 'two', 'watched', 'foreign'], ['set']];

/** What the games can be told apart by, in three groups: how they went, against whom, by which rules. */
export function lotsOf(all: GameRecord[]): Lot[][] {
  const lots = new Map<string, Lot>();
  for (const r of all)
    for (const x of traitsOf(r)) {
      const key = keyOf(x);
      if (!lots.has(key)) lots.set(key, { ...x, games: [] });
      lots.get(key)!.games.push(r);
    }
  // What holds for every game tells nothing apart, and a name nothing if they were there each time that two sat here.
  const two = lots.get(keyOf({ t: 'two' }))?.games ?? [];
  const telling = [...lots.values()].filter(({ t, games }) => games.length < all.length && !(t === 'friend' && games.length === two.length && games.every((g, i) => g === two[i])));
  return GROUPS.map((kinds) => kinds.flatMap((t) => telling.filter((l) => l.t === t).sort((x, y) => ('level' in x && 'level' in y ? x.level - y.level : y.games.length - x.games.length))));
}
