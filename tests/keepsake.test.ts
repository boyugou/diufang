import { beforeEach, expect, it, vi } from 'vitest';
import { presetById } from '../src/engine/rules';

const shelf = () => {
  const all = new Map<string, string>();
  return { getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v), removeItem: (k: string) => void all.delete(k), clear: () => all.clear() };
};
const [tab, browser] = [shelf(), shelf()];
vi.stubGlobal('sessionStorage', tab);
vi.stubGlobal('localStorage', browser);
const { forget, hasPassed, isAhead, isBusy, keep, lastKept, leftOf, ownKept } = await import('../src/game/keepsake');
type Kept = NonNullable<ReturnType<typeof lastKept>>;

const HOUR = 3600_000;
const NOW = Date.UTC(2027, 0, 10, 12);
const ticket = { id: 'a', stun: false, hosting: true, name: { user: 'u', pass: 'p' }, theirs: 'their code', code: null as string | null };
const log = { match: 'abcdefghijkl', game: 1, rule: presetById('shiwufang')!.engine, clock: null, actions: [112, 97, 113, 98, 114], left: [0, 0] as [number, number], cuts: 0, over: null };
const game: Kept = { id: 'a', at: NOW, ticket, state: { side: 0, log, hash: 7 }, them: { name: '建国', lang: 'zh', app: '1.1.0' }, sent: true, by: 99 };

beforeEach(() => {
  tab.clear();
  browser.clear();
});

it('keeps a game with a friend until the two go on with it, whatever becomes of the way to them', () => {
  expect(leftOf(game, NOW + 11 * HOUR)).toBe(game);
  for (const days of [1, 30, 400]) expect(leftOf(game, NOW + days * 24 * HOUR), `${days} days`).toEqual({ ...game, ticket: null, sent: false });
});

it('leaves a code alone that may still be answered, whether there is a game yet or not', () => {
  const out = { ...game, ticket: { ...ticket, code: 'my invitation', theirs: '' } };
  for (const k of [out, { ...out, them: null }]) expect(leftOf(k, NOW + 20 * HOUR)).toBe(k);
});

it('lets go of what nobody comes back for', () => {
  const later = NOW + 13 * HOUR;
  const gone: [string, Partial<Kept>][] = [
    ['a meeting without a game', { state: null }],
    ['a game that was given up', { state: { ...game.state!, log: { ...log, over: { how: 'resign', by: 1 } } } }],
    ['three stones', { state: { ...game.state!, log: { ...log, actions: log.actions.slice(0, 3) } } }],
  ];
  for (const [what, change] of gone) {
    expect(leftOf({ ...game, ...change }, NOW + HOUR), what).not.toBeNull();
    expect(leftOf({ ...game, ...change }, later), what).toBeNull();
  }
});

it('is there for this tab and for the next one, and goes when it is given back', () => {
  keep(game);
  expect(ownKept()).toEqual(game);
  tab.clear();
  expect([ownKept(), lastKept()]).toEqual([null, game]);
  forget('another');
  expect(lastKept()).toEqual(game);
  forget('a');
  expect(lastKept()).toBeNull();
  browser.setItem('diufang.friend', '{"id":');
  expect(lastKept()).toBeNull();
});

it('knows which of two pages has got further with a game', () => {
  const at = (change: Partial<typeof log>): Kept => ({ ...game, id: 'b', state: { ...game.state!, log: { ...log, ...change } } });
  const further = [at({}), at({ actions: [...log.actions, 99] }), at({ cuts: 1, actions: [112] }), at({ game: 2, actions: [] })];
  const behind = [at({ actions: log.actions.slice(1) }), { ...game, state: null }, at({ match: 'zyxwvutsrqpo', actions: [...log.actions, 99] })];
  expect(further.map((k) => isAhead(k, game))).toEqual([true, true, true, true]);
  expect(behind.map((k) => isAhead(k, game))).toEqual([false, false, false]);
});

it('leaves a game that stands where it stood to the page that has the friend, or else to the younger one', () => {
  const [old, young] = [{ ...game, id: 'mp1a-old', open: false }, { ...game, id: 'mp2b-new', open: false }];
  expect([isAhead(young, old), isAhead(old, young)]).toEqual([true, false]);
  const found = { ...old, open: true };
  expect([isAhead(young, found), isAhead(found, young)]).toEqual([false, true]);
  // Whoever has got further goes on in any case.
  const further = { ...old, state: { ...game.state!, log: { ...log, actions: [...log.actions, 99] } } };
  expect([isAhead({ ...young, open: true }, further), isAhead(further, { ...young, open: true })]).toEqual([false, true]);
});

it('knows when a tab that the browser brings back has been asleep while another one went on', () => {
  const own = { ...game, at: NOW };
  // The same player: whatever was written last counts, also a game that nobody had come to before, and one that was begun anew.
  const later = [{ ...own, at: NOW + 1 }, { ...own, at: NOW + 1, state: { ...game.state!, log: { ...log, game: 2, actions: [] } } }];
  expect(later.map((k) => hasPassed(k, own))).toEqual([true, true]);
  expect(hasPassed({ ...own, at: NOW + 1 }, { ...own, them: null, state: { ...game.state!, log: { ...log, actions: [] } } })).toBe(true);
  // A page writes both at once. Where the browser had no room for the other one, its own is the younger.
  expect([own, { ...own, at: NOW - 1 }].map((k) => hasPassed(k, own))).toEqual([false, false]);
  // By another invitation the time says nothing: that may be another game, with somebody else.
  const other = { ...own, id: 'b', at: NOW + 1 };
  expect(hasPassed({ ...other, state: { ...game.state!, log: { ...log, actions: [...log.actions, 99] } } }, own)).toBe(true);
  expect(hasPassed({ ...other, state: { ...game.state!, log: { ...log, match: 'zyxwvutsrqpo' } } }, own)).toBe(false);
});

it('takes a page for busy as long as the two are at the board there and it is awake', () => {
  const busy = (k: Partial<Kept>, minutes: number) => isBusy({ ...game, ...k }, NOW + minutes * 60_000);
  expect([busy({ open: true }, 2), busy({ open: false }, 0), busy({ open: true }, 10)]).toEqual([true, false, false]);
  // Older versions do not say.
  expect([busy({}, 2), busy({}, 10)]).toEqual([true, false]);
});
