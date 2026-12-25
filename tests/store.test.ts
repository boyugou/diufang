import { beforeEach, expect, it, vi } from 'vitest';
import type { GameRecord, Setup } from '../src/game/store';
import { presetById } from '../src/engine/rules';
import { scored } from '../src/game/book';

/** What the browser keeps, as far as the game uses it. */
const shelf = new Map<string, string>();
const windows = new Set<(e: { key: string | null }) => void>();
vi.stubGlobal('addEventListener', (_: string, f: (e: { key: string | null }) => void) => void windows.add(f));
vi.stubGlobal('localStorage', {
  getItem: (k: string) => shelf.get(k) ?? null,
  setItem: (k: string, v: string) => void shelf.set(k, v),
  removeItem: (k: string) => void shelf.delete(k),
});
const put = (key: string, value: unknown) => shelf.set(`diufang.1.${key}`, JSON.stringify(value));
const lies = (key: string) => JSON.parse(shelf.get(`diufang.1.${key}`) ?? 'null') as unknown;
/** The game as it comes up with what lies on the shelf. */
const wake = async () => (vi.resetModules(), await import('../src/game/store'));

beforeEach(() => (shelf.clear(), windows.clear()));

const setup: Setup = { ruleId: 'wufang', rule: presetById('wufang')!.engine, seats: [{ kind: 'human' }, { kind: 'ai', level: 2 }], clock: { game: 300_000, turn: 0, byStones: false } };
const game: GameRecord = { id: 'a1', date: 1_798_000_000_000, setup, actions: [0, 6, 12, 18], left: [299_123.4, 300_000], hints: 1, undos: 0, result: { winner: 1, how: 'resign' }, kept: true };

it('finds everything as it was left', async () => {
  const home: GameRecord = { ...game, id: 'c3', setup: { ...setup, seats: [{ kind: 'human', name: '王二' }, { kind: 'human' }] } };
  const far: GameRecord = { ...game, id: 'b2', setup: { ruleId: null, rule: { ...setup.rule, hand: [12, 12], quiet: 9 }, seats: [{ kind: 'remote', name: '王二' }, { kind: 'human' }], clock: null }, foreign: true, start: [0, 2, 255] };
  const all = {
    settings: { scene: 'snow', season: true, pieces: 'date', effects: 0, ambience: 0.3, mute: true, help: false, aim: false, names: true, balance: true, haptics: false, still: false, quality: 'low', sharp: 'full', rate: 'full', effort: 'light' },
    choice: { ruleId: 'own', own: far.setup.rule, opponent: 'watch', level: 6, first: 'lot', clock: 'match', watch: [1, 6], speed: 'slow', names: ['王二', ''] },
    records: [game, far, home],
    remarks: { a1: '正月初二，在舅家下的', b2: 'c3!' },
    game: { ...game, date: undefined, result: undefined, kept: undefined, turn: 12_000.5 },
    past: { 'far 王二': { won: 3, lost: 1, drawn: 0, at: 1_790_000_000_000 }, 'here ': { won: 0, lost: 0, drawn: 1, at: 0 } },
    tally: { 'wufang.2': [3, 1, 0], 'own.6': [0, 9, 1] },
    streak: { now: -3, best: 5 },
    learned: { square: true },
    solved: { 'wufang-1': { tries: 2, at: 1_798_000_000_000, help: 1 }, 'wufang-2': { tries: 1, at: 1 } },
    tried: { 'wufang-3': { tries: 4, help: 2 } },
    daily: { last: 20_811, run: 3, best: 8, days: { 20_810: 'wufang-1', 20_811: 'wufang-2' } },
    position: { ruleId: null, rule: { ...setup.rule, placeMode: 1 }, cells: Array.from({ length: 25 }, (_, p) => p % 5), side: 1, placing: true, gone: [2, 0] },
  };
  for (const [k, v] of Object.entries(all)) put(k, v);
  const s = await wake();
  const now = { settings: s.settings, choice: s.choice, records: s.records, remarks: s.remarks, game: s.saved, past: s.past, tally: s.tally, streak: s.streak, learned: s.learned, solved: s.solved, tried: s.tried, daily: s.daily, position: s.draft };
  for (const [k, v] of Object.entries(all)) expect(now[k as keyof typeof now].value, k).toEqual(JSON.parse(JSON.stringify(v)));
});

it('lets no older copy of a game take the place of what became of it', async () => {
  const s = await wake();
  const far: Setup = { ...setup, seats: [{ kind: 'human' }, { kind: 'remote', name: '建国' }] };
  const copy = (n: number, undos = 0, how: 'open' | 'resign' = 'open'): GameRecord => ({ ...game, id: 'far1', kept: undefined, setup: far, undos, actions: [0, 6, 12, 18, 1, 7, 13, 19].slice(0, n), result: { winner: how === 'open' ? 2 : 0, how } });
  const now = () => s.records.value.map((r) => [r.actions.length, r.undos, r.result.how]);
  // Another window has got further, and to the end.
  for (const [c, book] of [
    [copy(6), [6, 0, 'open']],
    [copy(4), [6, 0, 'open']],
    [copy(8, 0, 'resign'), [8, 0, 'resign']],
    [copy(4), [8, 0, 'resign']],
    [copy(8), [8, 0, 'resign']],
    [copy(6, 0, 'resign'), [8, 0, 'resign']],
    // The two agreed to take back the last turn, and the game goes on.
    [copy(5, 1), [5, 1, 'open']],
    [copy(8), [5, 1, 'open']],
    [copy(7, 1, 'resign'), [7, 1, 'resign']],
  ] as const) {
    s.remember(c);
    expect(now()).toEqual([book]);
  }
});

it('forgets no old game, nor counts it twice, when there is no room for a new one', async () => {
  const home = (id: string): GameRecord => ({ ...game, id, kept: undefined, setup: { ...setup, seats: [{ kind: 'human', name: '王二' }, { kind: 'human' }] } });
  put('records', Array.from({ length: 300 }, (_, i) => home(`g${i}`)));
  put('remarks', { g299: '头一盘' });
  const s = await wake();
  const { setItem } = localStorage;
  localStorage.setItem = (k, v) => {
    if (v.length > (shelf.get(k)?.length ?? 0)) throw new Error('full');
    setItem(k, v);
  };
  s.remember({ ...home('new'), actions: [...game.actions, 24, 23, 22] });
  expect([s.records.value[0].id, s.records.isSafe(), s.forgetful.value]).toEqual(['new', false, true]);
  expect([(lies('records') as GameRecord[]).length, lies('past'), lies('remarks')]).toEqual([300, null, { g299: '头一盘' }]);
  localStorage.setItem = setItem;
  s.remember(home('newer'));
  expect([s.records.isSafe(), s.forgetful.value]).toEqual([true, false]);
  expect((lies('records') as GameRecord[]).slice(0, 2).map((r) => r.id)).toEqual(['newer', 'new']);
});

it('makes the best of what another version left', async () => {
  const { quietResult: _, ...older } = setup.rule;
  put('settings', { scene: 'moon', pieces: 'date', effects: 7, language: 'fr' });
  put('choice', { ruleId: 'nine-lines', level: 9, first: 'them' });
  put('records', [{ ...game, setup: { ...setup, rule: older } }, { ...game, id: 'd4', date: 1e21 }, { ...game, result: { winner: 0, how: 'struck by lightning' } }, { ...game, result: { winner: 3, how: 'few' } }, { ...game, setup: { ...setup, ruleId: 'nine-lines' } }, null, 'x', { ...game, id: 'c3' }]);
  put('tally', { 'wufang.1': [1, 2], 'wufang.2': [1, 2, 3] });
  // As many points as another board has
  put('position', { ruleId: 'wufang', rule: setup.rule, cells: Array(49).fill(0), side: 0, placing: false, gone: null });
  const s = await wake();
  expect(s.draft.value).toBeNull();
  expect(s.settings.value).toMatchObject({ scene: 'loess', pieces: 'date', effects: 0.8, aim: true });
  expect(s.settings.value).not.toHaveProperty('language');
  expect(s.choice.value).toMatchObject({ ruleId: 'wufang', level: 1, first: 'them', watch: [4, 5], speed: 'normal', names: ['', ''] });
  expect(s.records.value.map((r) => r.id)).toEqual(['a1', 'c3']);
  expect(s.records.value[0].setup.rule.quietResult).toBe(0);
  expect(s.tally.value).toEqual({ 'wufang.2': [1, 2, 3] });
});

it('leaves what only another version understands where it is', async () => {
  const newer = [{ ...game, id: 'n1', result: { winner: 0, how: 'struck by lightning' } }, { ...game, id: 'n2', setup: { ...setup, ruleId: 'nine-lines' } }];
  const [old, late] = [{ ...game, id: 'a0' }, { ...game, id: 'a9' }];
  put('settings', { scene: 'moon', pieces: 'date', effects: 7, language: 'fr' });
  put('records', [newer[0], old, newer[1], late]);
  put('tally', { 'wufang.1': [1, 2], 'wufang.2': [1, 2, 3] });
  put('game', { ...game, mode: 'blindfold', setup: { ...setup, ruleId: 'nine-lines' } });
  put('remarks', { a0: '好', n1: { drawn: [3, 5] } });
  const before = new Map(shelf);
  const s = await wake();
  // Another window changes something, and says so.
  windows.forEach((f) => ['diufang.1.records', 'diufang.1.settings', 'diufang.1.game', null].forEach((key) => f({ key })));
  expect(shelf).toEqual(before);

  s.change({ mute: true });
  expect(lies('settings')).toMatchObject({ mute: true, scene: 'moon', pieces: 'date', effects: 7, language: 'fr' });
  s.change({ scene: 'snow' });
  expect(lies('settings')).toMatchObject({ mute: true, scene: 'snow', effects: 7, language: 'fr' });
  s.change({ scene: 'loess' });
  expect(lies('settings')).toMatchObject({ scene: 'loess' });
  s.countUp('wufang', 2, 0);
  expect(lies('tally')).toEqual({ 'wufang.1': [1, 2], 'wufang.2': [2, 2, 3] });
  s.remark('a0', '');
  expect(lies('remarks')).toEqual({ n1: { drawn: [3, 5] } });

  const ids = () => (lies('records') as GameRecord[]).map((r) => r.id);
  s.remember({ ...game, id: 'a1' });
  expect(ids()).toEqual(['n1', 'a1', 'n2', 'a0', 'a9']);
  s.records.value = s.records.value.filter((r) => r.id !== 'a0');
  expect(ids()).toEqual(['n1', 'a1', 'n2', 'a9']);
  s.records.value = [];
  expect(ids()).toEqual(['n1', 'n2']);
  expect(s.records.value).toEqual([]);
});

it('carries fields of a game that only another version knows, as long as they are short', async () => {
  const field = (length: number) => 'x'.repeat(length - 2);
  const odd = { 'a.b': 1, 'setup.rule.cols': 9, '': 1, '7': 1 };
  put('records', [
    { ...game, most: field(2000), much: field(2001), many: Array(1000).fill(12), none: null, ...odd },
    // A field that is known has to be right. If it is not, the whole game waits for the other version, as it is.
    { ...game, id: 'b2', kept: 'forever', most: 1 },
    { ...game, id: 'c3', setup: { ...setup, seats: [{ kind: 'human', name: 5, hat: 'straw' }, { kind: 'human' }] } },
  ]);
  const s = await wake();
  expect(s.records.value).toEqual([{ ...game, unread: { most: field(2000), none: null } }]);
  const [, b, c] = lies('records') as unknown[];
  s.records.value = [...s.records.value];
  expect(lies('records')).toEqual([{ ...game, most: field(2000), none: null }, b, c]);

  // Another window with the later version has something else to say about it.
  put('records', [{ ...game, none: 5 }]);
  windows.forEach((f) => f({ key: 'diufang.1.records' }));
  s.remark('a1', '好');
  expect(lies('records')).toEqual([{ ...game, none: 5 }]);
  s.records.value = s.records.value.map((r) => ({ ...r, hints: 0 }));
  expect(lies('records')).toEqual([{ ...game, hints: 0, none: 5 }]);
});

it('knows how it went with others after the games have dropped out of the book', async () => {
  const against = (id: number, winner: 0 | 1 | 2): GameRecord => ({ ...game, id: `${id}`, date: id, kept: undefined, setup: { ...setup, seats: [{ kind: 'human' }, { kind: 'remote', name: '王二' }] }, result: { winner, how: 'few' } });
  // What an older version has left counts as well.
  put('records', [against(4, 0), { ...against(3, 0), kept: true }, against(2, 1), against(1, 2)]);
  const s = await wake();
  const all = { 'far 王二': { won: 2, lost: 1, drawn: 1, at: 4 } };
  const now = () => [s.records.value.filter((r) => +r.id < 5).map((r) => +r.id), s.past.value['far 王二'], scored(s.records.value, s.past.value)];
  expect(now()).toEqual([[4, 3, 2, 1], undefined, all]);
  const others = (n: number) => Array.from({ length: n }, () => s.remember({ ...game, id: s.newId(), kept: undefined }));
  others(s.KEEP - 2);
  expect(now()).toEqual([[4, 3, 2], { won: 0, lost: 0, drawn: 1, at: 1 }, all]);
  others(5);
  expect(now()).toEqual([[3], { won: 1, lost: 1, drawn: 1, at: 4 }, all]);
  expect(lies('past')).toEqual(s.past.value);
});

it('keeps what was written about a game for as long as the game itself', async () => {
  const book = ['a', 'b', 'c'].map((id): GameRecord => ({ ...game, id, kept: undefined }));
  put('records', book);
  const s = await wake();
  const now = () => s.records.value.map((r) => [r.id, !!r.kept, s.remarkOn(r.id)]);
  s.remark('b', ' 头一回\n赢他\u202e ');
  // A page with writing on it is one to keep.
  expect(now()).toEqual([['a', false, ''], ['b', true, '头一回 赢他'], ['c', false, '']]);
  expect(lies('remarks')).toEqual({ b: '头一回 赢他' });
  s.remark('c', '长'.repeat(99));
  expect(s.remarkOn('c')).toBe('长'.repeat(s.LONGEST_REMARK));
  for (const id of ['constructor', '__proto__', 'x']) expect(s.remarkOn(id)).toBe('');

  // It is torn out with the page, and comes back with it, where it was.
  const before = now();
  const back = s.tearOut('b');
  expect(now()).toEqual([before[0], before[2]]);
  expect(lies('remarks')).toEqual({ c: s.remarkOn('c') });
  s.remember({ ...game, id: 'new' });
  back();
  back();
  expect(now()).toEqual([['new', true, ''], ...before]);

  // It is rubbed out alone, and goes with a game that drops out because nobody wanted to keep it.
  s.remark('c', '  ');
  s.records.value = s.records.value.map((r) => (r.id === 'b' ? { ...r, kept: false } : r));
  const undone = s.tearOut('b');
  undone();
  expect(now().slice(2)).toEqual([['b', false, '头一回 赢他'], ['c', true, '']]);
  for (let i = 0; i < s.KEEP; i++) s.remember({ ...game, id: `x${i}`, kept: undefined });
  expect(s.records.value.some((r) => r.id === 'b')).toBe(false);
  expect(lies('remarks')).toEqual({});
});

it('takes over what another window has written', async () => {
  const s = await wake();
  put('records', [game]);
  put('settings', { scene: 'snow' });
  windows.forEach((f) => f({ key: 'diufang.1.records' }));
  expect(s.records.value).toHaveLength(1);
  expect(s.settings.value.scene).toBe('loess');
  shelf.clear();
  windows.forEach((f) => f({ key: null }));
  expect(s.records.value).toEqual([]);
  expect(shelf.size).toBe(0);
});

it('starts whatever lies there', async () => {
  const fresh = await wake();
  const usual = JSON.stringify([fresh.settings, fresh.choice, fresh.records, fresh.remarks, fresh.saved, fresh.past, fresh.tally, fresh.streak, fresh.daily, fresh.draft].map((x) => x.value));
  const junk = [null, 5, true, 'x', [], [null], [{}], {}, { a: null }, { actions: [1] }, { setup: {}, actions: [], result: {} }];
  for (const j of junk) {
    for (const k of ['settings', 'choice', 'records', 'remarks', 'game', 'position', 'past', 'tally', 'streak', 'learned', 'solved', 'tried', 'daily']) put(k, j);
    const s = await wake();
    expect(JSON.stringify([s.settings, s.choice, s.records, s.remarks, s.saved, s.past, s.tally, s.streak, s.daily, s.draft].map((x) => x.value)), JSON.stringify(j)).toBe(usual);
  }
  shelf.set('diufang.1.records', '[{"id":');
  expect((await wake()).records.value).toEqual([]);
});
