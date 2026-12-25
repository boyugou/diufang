import { gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Came } from '../src/game/archive';
import { scored } from '../src/game/book';
import type { GameRecord, Saved, Setup } from '../src/game/store';
import { presetById, type RuleSpec } from '../src/engine/rules';
import { breathe } from './setup';

/** What a browser keeps, up to so many characters. */
const shelf = new Map<string, string>();
let room = Infinity;
/** Every key it was told to write or to drop, one after the other. */
const orders: string[] = [];
vi.stubGlobal('localStorage', {
  getItem: (k: string) => shelf.get(k) ?? null,
  setItem(k: string, v: string) {
    orders.push(k);
    if (v.length > room) throw new DOMException('no room', 'QuotaExceededError');
    shelf.set(k, String(v));
  },
  removeItem(k: string) {
    orders.push(k);
    shelf.delete(k);
  },
});
const NAMES = ['settings', 'choice', 'records', 'remarks', 'game', 'position', 'past', 'tally', 'streak', 'learned', 'solved', 'tried', 'daily', 'name'];
type Things = Record<string, unknown>;

/** Opens the game on a device where all this lies in the store. */
async function device(things: Things, lang?: string) {
  shelf.clear();
  if (lang) shelf.set('diufang.lang', lang);
  for (const [k, v] of Object.entries(things)) shelf.set(`diufang.1.${k}`, JSON.stringify(v));
  vi.resetModules();
  const [archive, store, i18n] = [await import('../src/game/archive'), await import('../src/game/store'), await import('../src/i18n')];
  return { ...archive, store, i18n };
}
type Device = Awaited<ReturnType<typeof device>>;
const lies = () => Object.fromEntries(NAMES.flatMap((k) => (shelf.has(`diufang.1.${k}`) ? [[k, JSON.parse(shelf.get(`diufang.1.${k}`)!) as unknown]] : [])));
const whole = (a: ReturnType<Device['open']>) => {
  if (typeof a === 'string') throw new Error(a);
  return a;
};
const come = (x: Came | 'full') => {
  if (x === 'full') throw new Error(x);
  return x;
};
/** The format, written down a second time. */
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
function inDigits(n: bigint, length: number) {
  let out = '';
  for (; n > 0n; n /= 62n) out = DIGITS[Number(n % 62n)] + out;
  return out.padStart(length, '0');
}
function wrap(bytes: Uint8Array, version = 1) {
  let body = `${bytes.length}x`;
  for (let i = 0; i < bytes.length; i += 32) body += inDigits(BigInt(`0x${Buffer.concat([bytes.subarray(i, i + 32), Buffer.alloc(32)]).subarray(0, 32).toString('hex')}`), 43);
  let h = 0x811c9dc5;
  for (const c of body) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  h ^= h >>> 15;
  return `diufang${version}x${body}${inDigits(BigInt(h >>> 0), 6)}`;
}
const made = (x: unknown) => wrap(gzipSync(JSON.stringify(x)));
function unwrap(code: string) {
  const [, , size, rest] = /^diufang(\d+)x(\d+)x(.*)$/.exec(code)!;
  const blocks = rest.slice(0, -6).match(/.{43}/g)!.map((b) => [...b].reduce((n, c) => n * 62n + BigInt(DIGITS.indexOf(c)), 0n).toString(16).padStart(64, '0'));
  return Buffer.from(blocks.join(''), 'hex').subarray(0, +size);
}

/** Everything that lies on one device, brought to another. */
const move = async (from: Things, to: Things): Promise<Device & { came: Came }> => {
  const there = await device(to);
  return { ...there, came: come(there.merge(whole(there.open(made({ at: NOW, lang: null, ...from }))))) };
};

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 24, 15).getTime();
const today = Date.UTC(2026, 11, 24) / DAY;
beforeEach(() => void vi.useFakeTimers({ now: NOW, toFake: ['Date'] }));
afterEach(() => {
  room = Infinity;
  vi.useRealTimers();
});

const rule = (id: string) => presetById(id)!.engine;
const setup: Setup = { ruleId: 'wufang', rule: rule('wufang'), seats: [{ kind: 'human' }, { kind: 'ai', level: 2 }], clock: null };
const saved = (id: string, actions: number[], more: Partial<Saved> = {}): Saved => ({ setup, actions, left: [0, 0], hints: 0, undos: 0, id, ...more });
const game = (id: string, day: number, more: Partial<GameRecord> = {}): GameRecord => ({ ...saved(id, [0, 6, 12, 18]), id, date: NOW - day * DAY, result: { winner: 0, how: 'resign' }, ...more });
const open = { winner: 2, how: 'open' } as const;
const own: RuleSpec = { ...rule('qifang'), hand: [12, 12], quiet: 9 };

const full = {
  settings: { scene: 'snow', season: false, pieces: 'date', effects: 0.2, ambience: 0.3, mute: true, help: false, aim: false, names: true, balance: true, haptics: false, still: true, quality: 'low', sharp: 'full', rate: 30, effort: 'light' },
  choice: { ruleId: 'own', own, opponent: 'human', level: 5, first: 'lot', clock: 'match', watch: [2, 6], speed: 'slow', names: ['王二', '李四'] },
  records: [game('c', 1, { kept: true }), game('b', 2, { setup: { ...setup, ruleId: null, rule: own, seats: [{ kind: 'remote', name: '王二' }, { kind: 'human' }], clock: { game: 300_000, turn: 0, byStones: false } }, foreign: true, start: [0, 2, 255], left: [299_123.4, 0] }), game('a', 9, { setup: { ...setup, seats: [{ kind: 'human', name: '王二' }, { kind: 'human' }] } })],
  remarks: { c: '正月初二，在舅家下的', b: 'c3!' },
  game: saved('d', [0, 6, 12, 18, 24], { turn: 12_000.5 }),
  position: { ruleId: 'wufang', rule: rule('wufang'), cells: Array.from({ length: 25 }, (_, p) => (p % 4 ? 0 : 1 + (p % 3))), side: 1, placing: false, gone: null },
  past: { 'far 王二': { won: 1, lost: 2, drawn: 0, at: NOW - 400 * DAY } },
  tally: { 'wufang.2': [3, 1, 0], 'own.6': [0, 9, 1] },
  streak: { now: -3, best: 5 },
  learned: { square: true, line: true },
  solved: { 'wufang-1': { tries: 2, at: NOW - DAY, help: 1 }, 'wufang-2': { tries: 1, at: NOW - 5 * DAY } },
  tried: { 'wufang-3': { tries: 4, help: 2 } },
  daily: { last: today, run: 3, best: 8, days: { [today - 1]: 'wufang-2', [today]: 'wufang-1' } },
  name: '李四',
};
const QUALITY = { quality: null, sharp: 'auto', rate: 60, effort: 'normal' };

describe('the text', () => {
  it('holds everything, in letters and digits, as the store has it', async () => {
    const { pack } = await device({ ...full, offered: true, lesson: 'x', distant: true }, 'en');
    const code = await pack();
    expect(code).toMatch(/^diufang1x\d+x[0-9A-Za-z]+$/);
    const inside = JSON.parse(gunzipSync(unwrap(code)).toString()) as Things;
    expect(inside).toEqual({ ...JSON.parse(JSON.stringify(full)), at: NOW, lang: 'en' });
  });

  it('is read by its length and its checksum, whatever stands around it', async () => {
    const { pack, open, merge, store } = await device(full);
    const code = await pack();
    const there = whole(open(code));
    expect(there).toMatchObject({ at: NOW, lang: null, strange: 0 });
    const lines = code.match(/.{1,76}/g)!.join('\r\n');
    for (const text of [`丢方存档，2026-12-24。\n\n${code}\n`, `https://example.org/play/#/moving/${code}`, `> ${lines}\n\nSent from my phone`, code.replace(/(.{100})/g, '$1\u200b')]) expect(whole(open(text)), text.slice(0, 40)).toEqual(there);
    expect(come(merge(there)).any).toBe(false);
    expect(store.records.value).toHaveLength(3);
  });

  it('says what is wrong with it, wherever it was damaged or cut', async () => {
    const { pack, open } = await device(full);
    const code = await pack();
    for (const text of ['', '丢方存档，2026-12-24。', 'diufang', 'PRWAvMXCWdADSAutKT4uGL8SiRvgjxUQC5', '1. c3 b2', 'x'.repeat(1e6), code.slice(9)]) expect(open(text), text.slice(0, 40)).toBe('foreign');
    expect(open(code.replace('diufang1x', 'diufang2x'))).toBe('newer');
    const body = code.indexOf('x', 9) + 1;
    for (let i = body; i < code.length; i++) {
      expect(open(code.slice(0, i)), `${i}`).toBe('cut');
      const other = code[i] === 'a' ? 'b' : 'a';
      expect(open(code.slice(0, i) + other + code.slice(i + 1)), `${i}`).toBe('damaged');
      if (i % 200 === 0) await breathe();
    }
    for (let i = 0; i < body; i++) expect(typeof open(code.slice(0, i) + 'q' + code.slice(i + 1)), `${i}`).toBe('string');
    expect(open(code.replace(/^diufang1x\d+x/, 'diufang1x9999999x'))).toBe('damaged');
  });

  it('is not packed where the browser cannot do that, and read all the same', async () => {
    const there = globalThis as { CompressionStream?: unknown };
    const { CompressionStream } = there;
    delete there.CompressionStream;
    const { pack, open } = await device(full);
    const code = await pack();
    there.CompressionStream = CompressionStream;
    expect(JSON.parse(unwrap(code).toString())).toMatchObject({ name: '李四' });
    expect(whole(open(code)).book.records).toHaveLength(3);
  });
});

describe('on a new device', () => {
  it('brings everything there, and nothing the second time', async () => {
    const { store, open, merge, pack, came, i18n } = await move(full, {});
    expect(came).toMatchObject({ games: 4, puzzles: 2, any: true, stays: false });
    expect(lies()).toEqual(JSON.parse(JSON.stringify({ ...full, settings: { ...full.settings, ...QUALITY } })));
    expect(i18n.lang.value).toBe('zh');
    const again = whole(open(await pack()));
    vi.setSystemTime(NOW + 3 * DAY);
    expect(come(merge(again))).toMatchObject({ games: 0, puzzles: 0, any: false, stays: false });
    expect(store.records.value).toHaveLength(3);
  });

  it('gives it all back', async () => {
    const before = { records: [game('z', 0)], solved: { 'wufang-9': { tries: 1, at: NOW } } };
    const { came, store } = await move(full, before);
    // This is how the new loudness gets to the ear.
    store.change({});
    came.undo();
    expect(lies()).toMatchObject(before);
    for (const k of ['settings', 'choice', 'streak', 'daily', 'learned', 'tally', 'tried'] as const) expect(store[k].value, k).toEqual(store[k].usual);
    expect(store.saved.value).toBeNull();
    expect(store.myName.value).toBe('');
  });

  it('is written in one go, however much it is, because our own apps write a file each time', async () => {
    const code = await (await device({ ...full, records: Array.from({ length: 200 }, (_, i) => game(`g${i}`, i)), remarks: { g7: '好' } }, 'en')).pack();
    const { open, merge } = await device({});
    const there = whole(open(code));
    const orderly = (change: () => void) => {
      orders.length = 0;
      change();
      return [...orders].sort();
    };
    const each = [...NAMES.map((k) => `diufang.1.${k}`), 'diufang.lang'].sort();
    let came: Came;
    expect(orderly(() => void (came = come(merge(there))))).toEqual(each);
    expect(orderly(() => came.undo())).toEqual(each);
  });

  it('speaks the language that was chosen there, unless one was chosen here', async () => {
    const code = await (await device(full, 'en')).pack();
    const fresh = await device({});
    const came = come(fresh.merge(whole(fresh.open(code))));
    expect(fresh.i18n.lang.value).toBe('en');
    came.undo();
    expect(fresh.i18n.lang.value).toBe('zh');
    const chosen = await device({}, 'zh');
    chosen.merge(whole(chosen.open(code)));
    expect(chosen.i18n.lang.value).toBe('zh');
  });

  it('is left as it was if there is no room', async () => {
    const code = await (await device({ ...full, records: Array.from({ length: 30 }, (_, i) => game(`g${i}`, i)) })).pack();
    const small = await device({ records: [game('z', 0)] });
    room = 9000;
    expect(small.merge(whole(small.open(code)))).toBe('full');
    expect(small.store.records.value.map((r) => r.id)).toEqual(['z']);
    expect(small.store.learned.value).toEqual({});
    expect(lies()).toMatchObject({ records: [{ id: 'z' }] });
  });
});

describe('on a device with things of its own', () => {
  const ids = (d: Device) => d.store.records.value.map((r) => r.id);

  it('puts two books together, each in its own order', async () => {
    // b was copied in long after it was played, but not before c. The same holds for t and x.
    const here = { records: [game('d', 1), game('b', 900), game('c', 4), game('a', 7)] };
    const there = { records: [game('y', 0), game('t', 500), game('x', 3), game('w', 5)] };
    const both = ['y', 'd', 't', 'x', 'b', 'c', 'w', 'a'];
    expect(ids(await move(there, here))).toEqual(both);
    expect(ids(await move(here, there))).toEqual(both);
  });

  it('takes the later copy of a game that is in both, and turns down its corner if either had it down', async () => {
    const longer = { actions: [0, 6, 12, 18, 24, 1] };
    const here = { records: [game('new here', 1), game('new there', 5, { result: open }), game('same', 6), game('corner', 7)].map((r) => ({ ...r, id: r.id.replace(' ', '-') })) };
    const there = { records: [game('new-there', 2, longer), game('new-here', 3, longer), game('same', 6, { kept: true }), game('corner', 8, longer)] };
    const { store, came } = await move(there, { records: here.records.map((r) => (r.id === 'corner' ? { ...r, kept: true } : r)) });
    expect(came.games).toBe(1);
    expect(store.records.value.map((r) => [r.id, r.actions.length, r.result.how, !!r.kept])).toEqual([
      ['new-here', 4, 'resign', false],
      ['new-there', 6, 'resign', false],
      ['same', 4, 'resign', true],
      ['corner', 4, 'resign', true],
    ]);
  });

  it('brings along what was written about a game, and writes over nothing', async () => {
    const there = { records: [game('x', 1), game('both', 2, { kept: true }), game('ours', 3), game('theirs', 4, { kept: true })], remarks: { x: '那搭的', both: '那搭写的', theirs: '也是那搭写的', gone: '这盘早没了' } };
    const here = { records: [game('both', 2), game('ours', 3), game('theirs', 4)], remarks: { both: '这搭写的', ours: '只有这搭有' } };
    const { store, open, merge, pack, came } = await move(there, here);
    expect(store.remarks.value).toEqual({ x: '那搭的', both: '这搭写的', ours: '只有这搭有', theirs: '也是那搭写的' });
    expect(came).toMatchObject({ games: 1, any: true });
    for (const text of [await pack(), made({ at: NOW, ...there })]) expect(come(merge(whole(open(text)))).any).toBe(false);
    came.undo();
    expect(lies()).toMatchObject(here);
    // A version that knows of no remarks has none in its text.
    expect((await move({ records: there.records }, here)).store.remarks.value).toEqual(here.remarks);
    expect((await move({ records: here.records, remarks: { both: '补写一句' } }, { records: here.records })).came).toMatchObject({ games: 0, any: true });
  });

  it('never makes the book thinner', async () => {
    const { KEEP } = (await device({})).store;
    const book = (name: string) => ({ records: Array.from({ length: KEEP }, (_, i) => game(`${name}${i}`, i + 1)) });
    const { store } = await move(book('a'), book('b'));
    expect(store.records.value).toHaveLength(2 * KEEP);
    store.remember(game('next', 0));
    expect(store.records.value).toHaveLength(2 * KEEP);
    expect(store.records.value[0].id).toBe('next');
    const last = KEEP - 1;
    expect(store.records.value.some((r) => r.id === `b${last}` || r.id === `a${last}`)).toBe(true);
  });

  it('adds up results without counting twice, and never takes any away', async () => {
    const here = {
      tally: { 'wufang.2': [1, 5, 0], 'wufang.1': [1, 0, 0] },
      streak: { now: 2, best: 3 },
      learned: { win: true, line: false },
      solved: { 'wufang-1': { tries: 9, at: NOW - 3 * DAY, help: 3 }, 'wufang-2': { tries: 1, at: NOW - DAY }, 'wufang-3': { tries: 3, at: NOW } },
      tried: { 'wufang-2': { tries: 1, help: 0 }, 'wufang-4': { tries: 7, help: 0 } },
      daily: { last: today, run: 1, best: 2, days: { [today - 9]: 'wufang-4', [today]: 'wufang-3' } },
      name: '张三',
    };
    const { store: s, came } = await move({ ...full, tried: { ...full.tried, 'wufang-4': { tries: 2, help: 3 } } }, here);
    expect(came).toMatchObject({ puzzles: 0, any: true });
    expect(s.tally.value).toEqual({ 'wufang.2': [3, 5, 0], 'wufang.1': [1, 0, 0], 'own.6': [0, 9, 1] });
    expect(s.streak.value).toEqual({ now: 2, best: 5 });
    expect(s.learned.value).toEqual({ win: true, line: true, square: true });
    // A cleaner solution on another day counts, one that is no cleaner does not.
    expect(s.solved.value).toEqual({ 'wufang-1': { tries: 2, at: NOW - DAY, help: 1 }, 'wufang-2': { tries: 1, at: NOW - 5 * DAY }, 'wufang-3': { tries: 3, at: NOW } });
    expect(s.tried.value).toEqual({ 'wufang-4': { tries: 7, help: 3 } });
    expect(s.daily.value).toEqual({ last: today, run: 3, best: 8, days: { [today - 9]: 'wufang-4', [today - 1]: 'wufang-2', [today]: 'wufang-3' } });
    expect(s.myName.value).toBe('张三');
  });

  it('counts no game with a friend twice, whether it is still in the book or not', async () => {
    const against = (...days: number[]) => days.map((d) => game(`g${d}`, d, { setup: { ...setup, seats: [{ kind: 'human' }, { kind: 'remote', name: '王二' }] } }));
    const score = (won: number, day: number, lost = 0) => ({ 'far 王二': { won, lost, drawn: 0, at: NOW - day * DAY } });
    const total = ({ store: s }: Device) => scored(s.records.value, s.past.value);
    // Two games were played there since, and two older ones have dropped out of that book.
    const there = { records: against(1, 2, 11, 12, 13), past: score(5, 14) };
    const here = { records: against(11, 12, 13, 14, 15), past: score(3, 16) };
    for (const [from, to] of [[there, here], [here, there]]) {
      const d = await move(from, to);
      expect(d.store.records.value).toHaveLength(7);
      expect(total(d)).toEqual(score(10, 1));
      expect(come(d.merge(whole(d.open(await d.pack())))).any).toBe(false);
      expect(come(d.merge(whole(d.open(made({ at: NOW, ...from }))))).any).toBe(false);
      d.came.undo();
      expect(lies()).toMatchObject(to);
    }
    // Games that were only ever played on one side add up.
    expect(total(await move({ records: against(1, 2) }, { records: against(3), past: score(0, 9, 1) }))).toEqual(score(3, 1, 1));
    // A version without such a count has the games all the same.
    expect(total(await move({ records: against(1, 2) }, {}))).toEqual(score(2, 1));
  });

  it('joins runs of days that touch, and no others', async () => {
    const days = async (a: [last: number, run: number], b: [last: number, run: number]) => {
      const [there, here] = [a, b].map(([last, run]) => ({ daily: { last: today - last, run, best: run } }));
      const { last, run, best } = (await move(there, here)).store.daily.value;
      return [today - last, run, best];
    };
    expect(await days([3, 5], [0, 3])).toEqual([0, 8, 8]);
    expect(await days([0, 3], [3, 5])).toEqual([0, 8, 8]);
    expect(await days([1, 5], [0, 3])).toEqual([0, 6, 6]);
    expect(await days([0, 9], [2, 3])).toEqual([0, 9, 9]);
    expect(await days([4, 5], [0, 3])).toEqual([0, 3, 5]);
    expect(await days([0, 1], [today, 0])).toEqual([0, 1, 1]);
  });

  it('changes only settings and rules that nobody has touched here, and says if there were any', async () => {
    const settings = { ...full.settings, ...QUALITY, scene: 'loess', season: true, effects: 0.8, ambience: 0.5, mute: false, pieces: 'stone', help: true };
    const choice = { ruleId: 'yanan', own: rule('yanan'), opponent: 'ai', level: 1, first: 'me', clock: 'none', watch: [4, 5], speed: 'normal', names: ['', ''] };
    const { store, came } = await move(full, { settings, choice });
    expect(came.stays).toBe(true);
    expect(store.settings.value).toEqual({ ...settings, pieces: 'date', effects: 0.2, ambience: 0.3, mute: true, help: false });
    expect(store.choice.value).toEqual({ ...choice, own, names: ['王二', '李四'] });
    const mine = { own: { ...own, quiet: 11 }, names: ['', '爸'] };
    const there = await move(full, { choice: { ...full.choice, ...mine } });
    expect(there.store.choice.value).toMatchObject(mine);
    expect(there.came.stays).toBe(true);
    // What each machine says for itself does not count.
    expect((await move(full, { settings: { ...full.settings, ...QUALITY } })).came.stays).toBe(false);
  });

  it('brings the position that was laid out there, unless there is one here', async () => {
    const mine = { ...full.position, cells: full.position.cells.map((c) => c && 3 - c) };
    const empty = { ...full.position, cells: full.position.cells.map(() => 0) };
    const both = async (here: Things) => (await move(full, here)).store.draft.value;
    expect(await both({})).toEqual(full.position);
    expect(await both({ position: empty })).toEqual(full.position);
    expect(await both({ position: mine })).toEqual(mine);
    expect((await move({}, { position: mine })).store.draft.value).toEqual(mine);
  });
});

describe('the game that waits', () => {
  const [short, long, other] = [[0, 6, 12, 18], [0, 6, 12, 18, 24, 1], [0, 6, 12, 7, 8]];
  /** Who waits afterwards and how far they are, and what the book says of game x. */
  const after = async (from: Things, to: Things) => {
    const { store: s, came } = await move(from, to);
    const x = s.records.value.find((r) => r.id === 'x');
    return [s.saved.value && `${s.saved.value.id}${s.saved.value.actions.length}`, x && `${x.result.how} ${x.actions.length}`, came.games];
  };
  const waits = (id: string, actions: number[]) => ({ game: saved(id, actions, { turn: 0 }) });
  const book = (...list: GameRecord[]) => ({ records: list });

  it('waits here as well, if there is none', async () => {
    expect(await after(waits('x', short), {})).toEqual(['x4', undefined, 1]);
    expect(await after(waits('x', [0]), {})).toEqual(['x1', undefined, 1]);
    expect(await after(waits('x', []), {})).toEqual([null, undefined, 0]);
    expect(await after(waits('x', short), waits('y', []))).toEqual(['x4', undefined, 1]);
  });
  it('goes into the book, if another one waits here', async () => {
    expect(await after(waits('x', short), waits('y', long))).toEqual(['y6', 'open 4', 1]);
    expect(await after(waits('x', [0, 6]), waits('y', long))).toEqual(['y6', undefined, 0]);
  });
  it('goes on from where it got to, wherever that was', async () => {
    expect(await after(waits('x', long), waits('x', short))).toEqual(['x6', undefined, 0]);
    expect(await after(waits('x', short), waits('x', long))).toEqual(['x6', undefined, 0]);
    // It went another way here, and here one stays with that.
    expect(await after(waits('x', long), waits('x', other))).toEqual(['x5', undefined, 0]);
    expect(await after(book(game('x', 0, { actions: long, result: open })), waits('x', short))).toEqual(['x6', 'open 6', 1]);
  });
  it('waits no longer, once it was played to its end', async () => {
    expect(await after(book(game('x', 0, { actions: long })), waits('x', short))).toEqual([null, 'resign 6', 1]);
    expect(await after(waits('x', short), book(game('x', 0, { actions: long })))).toEqual([null, 'resign 6', 0]);
    expect(await after(waits('x', short), book(game('x', 0, { actions: long, result: open })))).toEqual([null, 'open 6', 0]);
    expect(await after(waits('x', long), book(game('x', 2, { actions: short, result: open })))).toEqual(['x6', 'open 4', 0]);
  });
  it('has a name even if an older version gave it none', async () => {
    const from = { game: { ...saved('', short), id: undefined } };
    const { store, open, merge, pack } = await move(from, waits('y', long));
    const [r] = store.records.value;
    expect(r).toMatchObject({ id: NOW.toString(36), date: NOW, result: { winner: 2, how: 'open' } });
    expect(come(merge(whole(open(await pack())))).any).toBe(false);
  });
});

describe('what only a later version knows about a game', () => {
  const calm = { kind: 'ai', level: 2, mood: 'calm' };
  const clock = { game: 300_000, turn: 0, byStones: false };
  /** The game as this version knows it, and with fields of a later one wherever a game has any. */
  const plain = game('a', 5, { setup: { ...setup, clock }, result: open });
  const late = {
    ...plain,
    place: '西安',
    weather: { sky: 'rain', wind: [3, 5] },
    setup: { ...setup, rule: { ...setup.rule, quick: 1 }, seats: [{ kind: 'human', hat: 'straw' }, calm], clock: { ...clock, delay: 5 }, table: null },
    result: { ...open, margin: 3 },
  };
  const book = () => lies().records as Things[];

  it('stays with it through a remark, a rename and the way to another device', async () => {
    const here = await device({ records: [late, game('b', 6)] });
    const { records, remark } = here.store;
    // Whatever is done with a game sees only what is known here, and so does a new game by the same rules.
    const { unread, ...rest } = records.value[0];
    expect(rest).toEqual(plain);
    expect(Object.keys(unread!)).toHaveLength(8);
    remark('a', '在舅家下的');
    expect(book()[0]).toEqual({ ...late, kept: true });
    records.value = records.value.map((r) => (r.id === 'a' ? { ...r, setup: { ...r.setup, seats: [{ kind: 'human', name: '王二' }, r.setup.seats[1]] } } : r));
    const now = { ...late, kept: true, setup: { ...late.setup, seats: [{ kind: 'human', name: '王二', hat: 'straw' }, calm] } };
    expect(book()).toEqual([now, game('b', 6)]);

    const text = await here.pack();
    const there = await device({ records: [game('c', 1)] });
    come(there.merge(whole(there.open(text))));
    expect(book()).toEqual([game('c', 1), now, game('b', 6)]);
    expect(come(there.merge(whole(there.open(text)))).any).toBe(false);
    there.store.tearOut('a')();
    expect(book()).toContainEqual(now);
  });

  it('goes on with a game that is played on, but for what was said about the end', async () => {
    const { store } = await device({ records: [late] });
    const end = { actions: [0, 6, 12, 18, 24], date: NOW, result: { winner: 0, how: 'few' } } as const;
    store.remember({ ...plain, ...end, actions: [...end.actions] });
    expect(book()).toEqual([{ ...late, ...end }]);
  });

  it('is put together, if only one of two copies has it', async () => {
    // An older version has dropped it there, and played on.
    const longer = { actions: [0, 6, 12, 18, 24, 1], result: { winner: 1, how: 'few' } } as const;
    const after = game('a', 2, { ...longer, actions: [...longer.actions], setup: plain.setup });
    await move({ records: [after] }, { records: [late] });
    expect(book()).toEqual([{ ...late, ...longer, date: after.date }]);
    // Or it has dropped it here.
    const { came, open, merge } = await move({ records: [late] }, { records: [plain] });
    expect(book()).toEqual([late]);
    expect(came).toMatchObject({ games: 0, any: true });
    expect(come(merge(whole(open(made({ at: NOW, records: [late] }))))).any).toBe(false);
    came.undo();
    expect(book()).toEqual([plain]);
  });
});

describe('a text from anybody', () => {
  it('may come from a later version', async () => {
    const { open, merge, store } = await device({ records: [game('z', 1)] });
    const a = whole(
      open(
        made({
          at: NOW,
          lang: 'qin',
          settings: { ...full.settings, scene: 'moon', weather: 'rain' },
          records: [game('a', 1), { ...game('b', 1), result: { winner: 0, how: 'struck by lightning' } }, { ...game('c', 1), setup: { ...setup, ruleId: 'nine-lines' } }, { ...game('d', 1), mood: 'good' }],
          tally: { 'wufang.7': [1, 0, 0], 'nine-lines.1': [1, 0, 0], 'wufang.1': [1, 0, 0] },
          weather: ['rain'],
        }),
      ),
    );
    expect(a).toMatchObject({ lang: null, strange: 2 });
    expect(come(merge(a))).toMatchObject({ games: 2 });
    expect(store.records.value.map((r) => r.id)).toEqual(['z', 'a', 'd']);
    expect(store.settings.value).toMatchObject({ scene: 'loess', pieces: 'date' });
    expect(store.tally.value).toEqual({ 'wufang.1': [1, 0, 0] });
    expect(JSON.stringify(lies())).not.toMatch(/weather|lightning|nine-lines/);
    // Only what it says about a game that is understood here comes along.
    expect(lies().records).toMatchObject([{ id: 'z' }, { id: 'a' }, { id: 'd', mood: 'good' }]);
  });

  it('carries what only a later version understands to where it is understood', async () => {
    const strange = { ...game('b', 1), result: { winner: 0, how: 'struck by lightning' } };
    const { pack } = await device({ records: [game('a', 0), strange] });
    expect(JSON.parse(gunzipSync(unwrap(await pack())).toString())).toMatchObject({ records: [{ id: 'a' }, strange] });
  });

  it('cannot do any harm', async () => {
    const { open, merge, store } = await device({});
    const crowd = (g: object) => ({ ...game('ok', 1), ...g });
    const a = whole(
      open(
        made({
          at: 9e15,
          records: [
            crowd({ id: 'a/b' }),
            crowd({ id: '\ud800' }),
            crowd({ id: 'x'.repeat(41) }),
            crowd({ actions: Array(5001).fill(0) }),
            crowd({ left: [1e300, 0] }),
            crowd({ setup: { ...setup, clock: { game: 1e12, turn: 0, byStones: false } } }),
            crowd({ setup: { ...setup, seats: [{ kind: 'remote', name: `王\u202e二\n${'长'.repeat(99)}` }, { kind: 'human' }] } }),
            crowd({ id: 'home', setup: { ...setup, seats: [{ kind: 'human', name: `李\t${'四'.repeat(99)}` }, { kind: 'human', name: ' \u200b\n' }] } }),
          ],
          remarks: { ok: `好\u202e棋\n${'长'.repeat(99)}`, home: 5, 'a/b': '好', nowhere: '好', __proto__: '好' },
          choice: { ...full.choice, names: ['妈\n', '爸'.repeat(99)] },
          past: Object.fromEntries(['far ', 'here 爸', 'near 爸', '爸', 'here 爸\n', `far ${'长'.repeat(17)}`, 'far \u202e'].map((k) => [k, { won: 1, lost: 0, drawn: 0, at: 0 }])),
          game: { ...saved('g', [0, 6, 12, 18]), setup: { ...setup, seats: [{ kind: 'remote', name: '' }, { kind: 'human' }] } },
          tally: { 'wufang.0': [1, 1, 1], 'own.1x': [1, 1, 1], '': [1, 1, 1], __proto__: [1, 1, 1], 'own.3': [2, 0, 0] },
          daily: { last: today + 400, run: 1e9, best: 1 },
          name: 'x\u0000'.repeat(50),
        }),
      ),
    );
    expect(a.strange).toBe(6);
    merge(a);
    expect(store.records.value).toHaveLength(2);
    expect(store.records.value[0].setup.seats[0]).toEqual({ kind: 'remote', name: `王 二 ${'长'.repeat(12)}` });
    expect(store.records.value[1].setup.seats).toEqual([{ kind: 'human', name: `李 ${'四'.repeat(14)}` }, { kind: 'human' }]);
    expect(store.remarks.value).toEqual({ ok: `好 棋 ${'长'.repeat(56)}` });
    expect(store.choice.value.names).toEqual(['妈', '爸'.repeat(16)]);
    expect(store.saved.value).toBeNull();
    expect(store.tally.value).toEqual({ 'own.3': [2, 0, 0] });
    expect(Object.keys(store.past.value)).toEqual(['far ', 'here 爸']);
    expect(store.daily.value).toEqual(store.daily.usual);
    expect(store.myName.value).toHaveLength(16);
    for (const daily of [{ last: today, run: 1e9, best: 1e9 }, { last: today + 2, run: 1, best: 1 }]) expect(whole(open(made({ daily }))).book.daily).toEqual(store.daily.usual);
    expect(whole(open(made({ daily: { last: today + 1, run: 1, best: 1 } }))).book.daily.run).toBe(1);
  });

  it('is damaged, or empty, if there is no such thing in it', async () => {
    const { open } = await device({});
    for (const b of [Buffer.from('null'), Buffer.alloc(0), Buffer.from('{"records":['), Buffer.from([0x1f]), Buffer.from([0x1f, 0x8b, 8, 0, 0, 0]), gzipSync('{}').subarray(0, 12)]) expect(open(wrap(b)), b.toString('hex')).toBe('damaged');
    for (const x of [5, 'x', [], {}, { records: 5 }, { records: { length: 1e9 } }, { game: [] }]) expect(whole(open(made(x))), JSON.stringify(x)).toMatchObject({ strange: 0, book: { records: [], game: null } });
  });

  it('brings no more games than a book can show, and says how many it left out', async () => {
    const { open } = await device({});
    const a = whole(open(made({ records: Array.from({ length: 3200 }, (_, i) => game(`g${i}`, 1)) })));
    expect(a.book.records).toHaveLength(3000);
    expect(a.strange).toBe(200);
  });

  it('does not swell when it is opened', async () => {
    const { open } = await device({});
    const zeros = gzipSync(Buffer.alloc(80_000_000));
    const t = performance.now();
    expect(open(wrap(zeros))).toBe('damaged');
    // It may also lie about how much there is in it.
    zeros.writeUInt32LE(100, zeros.length - 4);
    expect(open(wrap(zeros))).toBe('damaged');
    // Or a field in it may have no bottom.
    const deep = JSON.stringify({ records: [{ ...game('a', 1), well: 0 }] }).replace('"well":0', `"well":${'['.repeat(1e5)}${']'.repeat(1e5)}`);
    expect(open(wrap(gzipSync(deep)))).toBe('damaged');
    expect(performance.now() - t).toBeLessThan(1000);
  });
});

it('is not brought again by the icon after everything was erased', async () => {
  const { store } = await device({ ...full, arrived: 'abc123' });
  vi.stubGlobal('sessionStorage', { setItem() {} });
  const all = new Proxy(localStorage, { ownKeys: () => [...shelf.keys()], getOwnPropertyDescriptor: (_, k) => ({ value: shelf.get(k as string), enumerable: true, configurable: true }) });
  vi.stubGlobal('localStorage', all);
  store.forget();
  expect([...shelf]).toEqual([['diufang.1.arrived', '"abc123"']]);
});
