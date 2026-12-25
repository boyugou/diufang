import { effect, signal, type Signal } from '@preact/signals';
import type { Effort, Level } from '../engine/ai';
import { LAST_ACTION, type Side } from '../engine/engine';
import { PRESETS, readRule, RULE_RANGES, type RuleSpec } from '../engine/rules';
import { cleanName, oneLine } from '../net/protocol';
import { byName, carrying, list, mended, number, oneOf, orNull, record, sifted, string, tagged, whole, yes, type Read, type Unread } from '../readers';
import type { Rate, Sharp } from '../scene/pace';
import type { PieceId, Quality, SceneId } from '../scene/types';
import { scored, type Score } from './book';

// Everything a player has done lives in this browser. The number goes up when the stored
// shape changes in a way old data cannot survive.
const PREFIX = 'diufang.1.';

/** What lies in the store under this name, or undefined. */
function stored(name: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(name) ?? '') as unknown;
  } catch {
    return undefined;
  }
}

/** What was changed and did not get into the store. */
const lost = new Set<string>();
/** Whether there is any of it, because the store is full or closed. The game still works, it just forgets. */
export const forgetful = signal(false);

/** What it takes to pass on what is kept, and to take in what comes from elsewhere: see archive.ts. */
export type Kept<T> = Signal<T> & {
  usual: T;
  read: Read<T>;
  /** the value as it is stored, with what only another version understands */
  whole(): unknown;
  /** false if the last change did not get into the store, because it is full or closed */
  isSafe(): boolean;
};

/**
 * A signal that remembers its value between visits, and takes over what another window of the game writes.
 * `read` keeps out what this version does not understand. Another one may have stored it, so it stays
 * where it is: nothing is written before the player changes something, and then it is put back.
 */
export function kept<T>(key: string, usual: T, read: Read<T>): Kept<T> {
  const name = PREFIX + key;
  const load = () => read(stored(name)) ?? usual;
  const s = signal(load());
  const whole = () => (read.onto ? read.onto(s.value, stored(name)) : s.value);
  let loading = true;
  effect(() => {
    const value = s.value;
    if (loading) return;
    try {
      if (value === null) localStorage.removeItem(name);
      else localStorage.setItem(name, JSON.stringify(whole()));
      lost.delete(name);
    } catch {
      lost.add(name);
    }
    forgetful.value = lost.size > 0;
  });
  loading = false;
  globalThis.addEventListener?.('storage', (e: StorageEvent) => {
    if (e.key !== name && e.key !== null) return;
    loading = true;
    s.value = load();
    loading = false;
  });
  return Object.assign(s, { usual, read, whole, isSafe: () => !lost.has(name) });
}

export interface Settings {
  scene: SceneId;
  /** another place with every season, and the lamp after dark */
  season: boolean;
  pieces: PieceId;
  effects: number;
  ambience: number;
  mute: boolean;
  /** marks that show what can be taken and where a stone may go */
  help: boolean;
  /** light up the point where the stone in the hand would land */
  aim: boolean;
  /** letters and numbers at the edge of the board, also while playing; they are always there when looking at records */
  names: boolean;
  /** the thread that shows who is ahead, also while playing; it is always there when watching */
  balance: boolean;
  /** a stone that lands can be felt, on devices that vibrate */
  haptics: boolean;
  /** no swaying leaves, no moving camera; null follows the system */
  still: boolean | null;
  /** null fits the machine */
  quality: Quality | null;
  sharp: Sharp;
  /** frames a second */
  rate: Rate;
  /** how much of the machine the engine may use */
  effort: Effort;
}

const USUAL: Settings = {
  scene: 'loess',
  season: false,
  pieces: 'stone',
  effects: 0.8,
  ambience: 0.5,
  mute: false,
  help: true,
  aim: true,
  names: false,
  balance: false,
  haptics: true,
  still: null,
  quality: null,
  sharp: 'auto',
  rate: 60,
  effort: 'normal',
};
export const settings = kept('settings', USUAL, mended(USUAL, {
  scene: oneOf<SceneId>('loess', 'wheat', 'slate', 'brick', 'shore', 'rain', 'snow', 'kang', 'lamp', 'lantern'),
  season: yes,
  pieces: oneOf<PieceId>('stone', 'pit', 'reed', 'corn', 'date', 'cap', 'coin', 'yunzi', 'jade'),
  effects: number(0, 1),
  ambience: number(0, 1),
  mute: yes,
  help: yes,
  aim: yes,
  names: yes,
  balance: yes,
  haptics: yes,
  still: orNull(yes),
  quality: orNull(oneOf<Quality>('low', 'mid', 'high')),
  sharp: oneOf<Sharp>('auto', 'soft', 'full'),
  rate: oneOf<Rate>(30, 60, 'full'),
  effort: oneOf<Effort>('light', 'normal', 'full'),
}));
export const change = (s: Partial<Settings>) => (settings.value = { ...settings.value, ...s });

/** Whoever sits here has a name only where two share this screen, and only if they gave one. */
export type Seat = { kind: 'human'; name?: string } | { kind: 'ai'; level: Level } | { kind: 'remote'; name: string };
/** One of two at this screen, by the name they typed. */
export const person = (typed = ''): Seat => {
  const name = cleanName(typed);
  return name ? { kind: 'human', name } : { kind: 'human' };
};

/** Milliseconds. */
export interface ClockSpec {
  game: number;
  turn: number;
  /** when the time for the game runs out, whoever has more stones wins, as in the Qianyang matches */
  byStones: boolean;
}

export interface Setup {
  /** a shipped rule set, or null for the player's own */
  ruleId: string | null;
  rule: RuleSpec;
  seats: [Seat, Seat];
  clock: ClockSpec | null;
}

/** `time`: the time for the game is up. `slow`: one move took too long. `open`: broken off, with nobody ahead by the rules. */
export type Ending = 'few' | 'stuck' | 'quiet' | 'resign' | 'time' | 'slow' | 'agreed' | 'open';
export interface Result {
  /** 2 is a draw */
  winner: Side | 2;
  how: Ending;
}

export interface Saved {
  setup: Setup;
  actions: number[];
  left: [number, number];
  /** what is left of the turn under way */
  turn?: number;
  hints: number;
  undos: number;
  /** what it is called, here and in the book. Older versions gave it a name only there. */
  id?: string;
  /** what it began from, if that was not the empty board */
  start?: number[];
}

const count = whole(0, Infinity);
const time = number(0, Infinity);
const setId = oneOf(...PRESETS.map((p) => p.id));
const level = whole<Level>(1, 6);
/** An option that did not exist yet when the rules were put away was off. */
const rule: Read<RuleSpec> = (x) => readRule({ ...Object.fromEntries(Object.keys(RULE_RANGES).map((k) => [k, 0])), ...(x as RuleSpec) });
const seat = tagged<Seat>('kind', {
  human: record<Extract<Seat, { kind: 'human' }>>({ kind: oneOf('human') }, { name: string }),
  ai: record<Extract<Seat, { kind: 'ai' }>>({ kind: oneOf('ai'), level }),
  remote: record<Extract<Seat, { kind: 'remote' }>>({ kind: oneOf('remote'), name: string }),
});
const SAVED = {
  setup: record<Setup>({
    ruleId: orNull(setId),
    rule,
    seats: list<Seat, [Seat, Seat]>(seat, 2),
    clock: orNull(record<ClockSpec>({ game: time, turn: time, byStones: yes })),
  }),
  actions: list(whole(0, LAST_ACTION), 0, Infinity),
  left: list<number, [number, number]>(time, 2),
  hints: count,
  undos: count,
};
const start = list(whole(0, 255), 0, Infinity);
/** The game that was interrupted, if there is one. */
export const saved = kept<Saved | null>('game', null, orNull(record<Saved>(SAVED, { turn: time, id: string, start })));

export interface GameRecord extends Saved {
  id: string;
  /** ms since 1970 */
  date: number;
  result: Result;
  /** the player wants to keep it, however many games come after */
  kept?: boolean;
  /** it came from outside: the human in it is not whoever sits here */
  foreign?: boolean;
  /** what only another version knows about it, see `carrying` */
  unread?: Unread;
}
const result = record<Result>({ winner: whole<Side | 2>(0, 2), how: oneOf<Ending>('few', 'stuck', 'quiet', 'resign', 'time', 'slow', 'agreed', 'open') });
/** ms from 1970 to the last day that a `Date` can hold */
const LATEST = 8.64e15;
export const records = kept<GameRecord[]>(
  'records',
  [],
  sifted(carrying<GameRecord>(record({ ...SAVED, id: string, date: number(-LATEST, LATEST), result }, { turn: time, kept: yes, foreign: yes, start }))),
);
/** What came of the games with other people that the book no longer holds: see `scored`. */
export const past = kept('past', {}, byName(record<Score>({ won: count, lost: count, drawn: count, at: number(-LATEST, LATEST) })));
/**
 * What somebody wrote about a game in the book, by the id of the game. It is not a part of the game, because
 * versions up to 1.1 drop whatever they do not know about a game as soon as they write the book.
 */
export const remarks = kept('remarks', {}, byName(string));
export const LONGEST_REMARK = 60;
export const cleanRemark = (s: string) => oneLine(s, LONGEST_REMARK).trim();
export const remarkOn = (id: string) => (Object.hasOwn(remarks.value, id) ? remarks.value[id] : '');
/** Writes a remark, or rubs it out. A page with writing on it is one to keep. */
export const remark = (id: string, typed: string) => {
  const { [id]: _, ...others } = remarks.value;
  const text = cleanRemark(typed);
  if (text === remarkOn(id)) return;
  remarks.value = text ? { ...others, [id]: text } : others;
  if (text && records.value.some((r) => r.id === id && !r.kept)) records.value = records.value.map((r) => (r.id === id ? { ...r, kept: true } : r));
};

/** How many games the book holds besides those the player wants to keep, or more, if two books were put together. */
export const KEEP = 300;
/** `r`, with what only another version knows about this other copy of the game. What that says about the end is true of that end alone. */
export const carriedOver = (r: GameRecord, copy: GameRecord | undefined): GameRecord => {
  const rest = Object.entries(copy?.unread ?? {}).filter(([k]) => !Object.hasOwn(r.unread ?? {}, k) && (copy!.date === r.date || !k.startsWith('result.')));
  return rest.length ? { ...r, unread: { ...r.unread, ...Object.fromEntries(rest) } } : r;
};
/** Whether the book tells more of a game than this copy of it: another window or device has gone on with it since. */
export const isBehind = ({ undos, actions, result }: Pick<GameRecord, 'undos' | 'actions' | 'result'>, known: GameRecord) =>
  undos < known.undos || (undos === known.undos && (actions.length < known.actions.length || (result.how === 'open' && known.result.how !== 'open')));
export const remember = (r: GameRecord) => {
  let room = Math.max(KEEP, records.value.filter((x) => !x.kept).length);
  const known = records.value.find((x) => x.id === r.id);
  if (known && isBehind(r, known)) return;
  const { unread: _, ...before }: Partial<GameRecord> = known ?? {};
  const all = [carriedOver({ ...before, ...r }, known), ...records.value.filter((x) => x !== known)];
  const stays = new Set(all.filter((x) => x.kept || room-- > 0));
  const gone = all.filter((x) => !stays.has(x));
  records.value = [...stays];
  // Where the new book did not get into the store, the old one is still there, and these games in it.
  if (!records.isSafe()) return;
  if (gone.length) past.value = scored(gone, past.value);
  for (const { id } of gone) remark(id, '');
};
/** Tears a page out of the book, with whatever was written on it. The function that comes back puts it in again. */
export const tearOut = (id: string) => {
  const book = records.value;
  const written = remarkOn(id);
  records.value = book.filter((r) => r.id !== id);
  remark(id, '');
  return () => {
    remark(id, written);
    records.value = [...records.value.filter((r) => r.id !== id), ...book.filter((r) => r.id === id)].sort((a, b) => book.indexOf(a) - book.indexOf(b));
  };
};

/** A position that somebody lays out by hand, as it stands: see laying.ts. */
export interface Draft {
  /** a shipped rule set, or null for the player's own */
  ruleId: string | null;
  rule: RuleSpec;
  /** 0 empty, 1 and 2 stones of the first and the second player, 3 and 4 dead ones of theirs */
  cells: number[];
  /** whose turn it is */
  side: Side;
  /** there are stones left to place */
  placing: boolean;
  /** how many of each side are neither on the board nor in hand, if somebody has said so */
  gone: [number, number] | null;
}
const laid = record<Draft>({
  ruleId: orNull(setId),
  rule,
  cells: list(whole(0, 4), 0, Infinity),
  side: whole<Side>(0, 1),
  placing: yes,
  gone: orNull(list<number, [number, number]>(count, 2)),
});
/** What the player was laying out last. */
export const draft = kept<Draft | null>(
  'position',
  null,
  orNull((x) => {
    const d = laid(x);
    return d && d.cells.length === d.rule.cols * d.rule.rows ? d : undefined;
  }),
);

let latest = 0;
/** A name for a game that has none. It says when, and nothing else on this device is called the same. */
export const newId = () => (latest = Math.max(latest + 1, Date.now())).toString(36);
/** Games shorter than this do not get into the book. */
export const SCRAP = 4;
/** Whether it is too short for the book. From a position that was laid out by hand, a single move may be the whole game. */
export const isScrap = ({ start, actions }: Pick<Saved, 'start' | 'actions'>) => actions.length < (start ? 1 : SCRAP);
/** Writes the interrupted game into the book as it stands, because another one begins. False if there was none. */
export function shelve(): boolean {
  const g = saved.value;
  saved.value = null;
  if (!g || isScrap(g)) return false;
  remember({ ...g, turn: undefined, id: g.id ?? newId(), date: Date.now(), result: { winner: 2, how: 'open' } });
  return true;
}

/** What was chosen for the last game, so that the next one starts from there. */
export interface Choice {
  ruleId: string;
  /** used when ruleId is 'own' */
  own: RuleSpec;
  opponent: 'ai' | 'human' | 'watch' | 'friend';
  level: Level;
  /** who begins: the player, the other side, or by lot */
  first: 'me' | 'them' | 'lot';
  clock: 'none' | 'quick' | 'match';
  /** the two levels to look on at, and how fast they play */
  watch: [Level, Level];
  speed: Speed;
  /** the two at this screen, as they typed it; whoever begins comes first */
  names: [string, string];
}
export type Speed = 'slow' | 'normal' | 'fast';
const FIRST: Choice = { ruleId: 'wufang', own: PRESETS[0].engine, opponent: 'ai', level: 1, first: 'me', clock: 'none', watch: [4, 5], speed: 'normal', names: ['', ''] };
export const choice = kept('choice', FIRST, mended(FIRST, {
  ruleId: oneOf('own', ...PRESETS.map((p) => p.id)),
  own: rule,
  opponent: oneOf<Choice['opponent']>('ai', 'human', 'watch', 'friend'),
  level,
  first: oneOf<Choice['first']>('me', 'them', 'lot'),
  clock: oneOf<Choice['clock']>('none', 'quick', 'match'),
  watch: list<Level, [Level, Level]>(level, 2),
  speed: oneOf<Speed>('slow', 'normal', 'fast'),
  names: list<string, [string, string]>(string, 2),
}));

/** Minutes a side for a whole game at a brisk pace, about five seconds a move. */
export const brisk = ({ cols, rows }: RuleSpec) => (cols * rows > 121 ? 20 : cols * rows > 64 ? 10 : 5);
export const clockFor = (clock: Choice['clock'], rule: RuleSpec): ClockSpec | null =>
  clock === 'none' ? null : clock === 'quick' ? { game: brisk(rule) * 60_000, turn: 0, byStones: false } : { game: 30 * 60_000, turn: 60_000, byStones: true };

/** Wins, losses and draws against each level, by rule set. */
export type Tally = Record<string, [won: number, lost: number, drawn: number]>;
export const tally = kept<Tally>('tally', {}, byName(list<number, Tally[string]>(count, 3)));
/** Games won in a row against the engine, now and at best. Below zero, games lost in a row. */
export const streak = kept('streak', { now: 0, best: 0 }, record({ now: whole(-Infinity, Infinity), best: count }));
/** Counts a game. The function that comes back takes it out again, in case the last move is taken back. */
export const countUp = (ruleId: string, level: Level, outcome: 0 | 1 | 2) => {
  const key = `${ruleId}.${level}`;
  const add = (n: number) => {
    const t = [...(tally.value[key] ?? [0, 0, 0])] as Tally[string];
    t[outcome] += n;
    const { [key]: _, ...others } = tally.value;
    tally.value = t.some(Boolean) ? { ...tally.value, [key]: t } : others;
  };
  add(1);
  const before = streak.value;
  const { now, best } = before;
  const next = outcome === 0 ? Math.max(now, 0) + 1 : outcome === 1 ? Math.min(now, 0) - 1 : 0;
  streak.value = { now: next, best: Math.max(best, next) };
  return () => {
    add(-1);
    streak.value = before;
  };
};

/** Where what was forgotten waits until the page is there again, in case it was a mistake. */
const GONE = 'diufang-gone';

/** Forgets everything this browser knows about the player. What came with an icon does not come again after that. */
export function forget() {
  try {
    const all = Object.entries(localStorage).filter(([key]) => key.startsWith('diufang.') && key !== `${PREFIX}arrived`);
    sessionStorage.setItem(GONE, JSON.stringify(all));
    for (const [key] of all) localStorage.removeItem(key);
  } catch {
    // nothing was stored to begin with
  }
}
/** If everything was forgotten just before this page was loaded: how to remember it again. */
export function forgotten(): (() => void) | null {
  try {
    const all = sessionStorage.getItem(GONE);
    sessionStorage.removeItem(GONE);
    return all ? () => (JSON.parse(all) as [string, string][]).forEach(([key, value]) => localStorage.setItem(key, value)) : null;
  } catch {
    return null;
  }
}

/** What this player is called on another device. */
export const myName = kept('name', '', string);
/**
 * What came in with the address of an icon on a home screen, by its checksum. The icon keeps that address, and
 * would bring it all again.
 */
export const arrived = kept('arrived', '', string);

/** Lessons finished and puzzles solved, by id. */
export const learned = kept<Record<string, boolean>>('learned', {}, byName(yes));
export interface Solved {
  /** goes it took, with the right one */
  tries: number;
  /** ms since 1970 */
  at: number;
  /** what had been given away by then: 1 which stone, 2 the move, 3 the solution */
  help?: number;
}
export const solved = kept<Record<string, Solved>>('solved', {}, byName(record<Solved>({ tries: count, at: number(0, Infinity) }, { help: count })));
/** Puzzles that have been tried, but not solved yet. */
export const tried = kept('tried', {}, byName(record<{ tries: number; help: number }>({ tries: count, help: count })));
/** The puzzle of the day. Days are counted from 1970. */
export interface Daily {
  /** the last day it was solved on, and how many days in a row that makes, now and at best */
  last: number;
  run: number;
  best: number;
  /** Which one was solved for a day, on the day or later. Versions before 1.1 only knew that of the last one, as `id`. */
  days?: Record<string, string>;
  id?: string;
}
export const daily = kept<Daily>('daily', { last: 0, run: 0, best: 0 }, record({ last: count, run: count, best: count }, { days: byName(string), id: string }));
