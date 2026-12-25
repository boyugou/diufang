// Everything a player has in one text, for moving to another device: the game book, the game that waits to be
// played on, results, puzzles, lessons, rules of their own, and settings. In the text stands
//
//     diufang1x<number of bytes>x<the bytes in letters and digits><checksum>
//
// The bytes are JSON, packed with gzip where the browser can do that, and the names in it are those of the store.
// People put such a text away and find it again years later, so every version has to read those before it. What is
// new gets a name of its own, as in the store. Only what older versions would misread takes the next number.

import { batch } from '@preact/signals';
import { gunzip } from '../engine/gunzip';
import { encodeRule, presetById, PRESETS, type RuleSpec } from '../engine/rules';
import { chosenLang, lang, type Lang } from '../i18n';
import { isLang } from '../languages';
import { fingerprint } from '../net/fingerprint';
import { cleanName, MAX_ACTIONS } from '../net/protocol';
import { speak } from '../speak';
import { scored, whoIn, type Scores } from './book';
import { digits, undigits } from './notation';
import { better, dayOf } from './solve';
import { carriedOver, choice, cleanRemark, daily, draft, isScrap, learned, myName, past, person, records, remarks, saved, settings, solved, streak, tally, tried, type Choice, type GameRecord, type Kept, type Saved, type Settings, type Setup, type Tally } from './store';

/** What goes along, by its name in the store. What was only for this device or for the moment stays: how far a lesson has got, a game with a friend. */
const SHELF = { settings, choice, records, remarks, game: saved, position: draft, past, tally, streak, learned, solved, tried, daily, name: myName };
type Book = { [K in keyof typeof SHELF]: (typeof SHELF)[K]['usual'] };
const PARTS = Object.keys(SHELF) as (keyof Book)[];

export interface Archive {
  /** when it was packed, in ms since 1970 */
  at: number;
  lang: Lang | null;
  book: Book;
  /** how many of the games this version does not understand */
  strange: number;
}

// ---- the text ----

const VERSION = 1;
/** Letters and digits only, like all our codes, for chat apps take some other signs for markup. 43 of them hold 32 bytes. */
const [BYTES, LETTERS] = [32, 43];
const CHECK = 6;
/** in bytes. No browser stores more than that for a page. */
const MOST = 6_000_000;
/** Enough characters of a file or a message to find an archive in it. */
export const LONGEST = 9_000_000;

const lettersFor = (bytes: number) => Math.ceil(bytes / BYTES) * LETTERS;
const hex = (n: number | bigint, length: number) => n.toString(16).padStart(length, '0');

function toLetters(bytes: Uint8Array): string {
  const blocks = Array.from({ length: Math.ceil(bytes.length / BYTES) }, (_, i) => Array.from({ length: BYTES }, (_, j) => hex(bytes[i * BYTES + j] ?? 0, 2)));
  return blocks.map((b) => digits(BigInt(`0x${b.join('')}`)).padStart(LETTERS, '0')).join('');
}
function toBytes(letters: string, length: number): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = 0; i * BYTES < length; i++) {
    const block = hex(undigits(letters.slice(i * LETTERS, (i + 1) * LETTERS)), 2 * BYTES);
    for (let j = 0; j < BYTES; j++) out[i * BYTES + j] = parseInt(block.slice(2 * j, 2 * j + 2), 16);
  }
  return out;
}
const checksum = (body: string) => digits(BigInt(fingerprint(new TextEncoder().encode(body)))).padStart(CHECK, '0');
/** The end of a code, which tells it from any other. */
export const sumOf = (code: string) => code.slice(-CHECK);

/** Safari before 16.4 and Firefox before 113 cannot pack. Then the text is four times as long, and does as well. */
async function squeeze(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  if (!('CompressionStream' in globalThis)) return bytes;
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}

/** Everything this player has, as one long word. */
export async function pack(): Promise<string> {
  const all = { at: Date.now(), lang: chosenLang(), ...Object.fromEntries(PARTS.map((k) => [k, SHELF[k].whole()])) };
  const bytes = await squeeze(new TextEncoder().encode(JSON.stringify(all)));
  const body = `${bytes.length}x${toLetters(bytes)}`;
  return `diufang${VERSION}x${body}${checksum(body)}`;
}

/** `foreign`: no archive at all. `cut`: the end is missing. `newer`: a later version packed it. `full`: there is no room here. */
export type Trouble = 'foreign' | 'cut' | 'damaged' | 'newer' | 'full';

/** Whether somebody means to bring in an archive, whole or not. */
export const isArchive = (text: string) => /diufang\d+x\d+x/.test(text);

/** Finds an archive in whatever was pasted or opened: the file, a link that carries it, or a message around it, broken into lines or not. */
export function open(text: string): Archive | Trouble {
  const [all, version, size, rest] = /diufang(\d{1,4})x(\d{1,7})x([0-9A-Za-z]*)/.exec(text.replace(/[\s\u200b-\u200d\ufeff]+/g, '')) ?? [];
  if (!all) return 'foreign';
  if (+version > VERSION) return 'newer';
  const length = +size;
  const end = lettersFor(length);
  if (length > MOST) return 'damaged';
  if (rest.length < end + CHECK) return 'cut';
  if (checksum(`${size}x${rest.slice(0, end)}`) !== rest.slice(end, end + CHECK)) return 'damaged';
  try {
    let bytes = toBytes(rest, length);
    if (bytes[0] === 0x1f) {
      // gunzip believes what the last four bytes say about the length.
      if (new DataView(bytes.buffer, length - 4).getUint32(0, true) > MOST) return 'damaged';
      bytes = gunzip(bytes);
    }
    return read(JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>);
  } catch {
    // The checksum only catches accidents.
    return 'damaged';
  }
}

// ---- what is in it ----

const DAY = 86_400_000;
/** Far more than a book holds with all its turned-down corners. Where it takes seconds to open, somebody wants to make trouble. */
const MOST_GAMES = 3000;
const part = <T>(s: Kept<T>, x: unknown): T => s.read(x) ?? s.usual;

/** Into the store only the game itself writes, and its readers trust that nothing there is out of all proportion. A text may come from anybody. */
const isSane = ({ id = '-', actions, left, turn = 0, setup: { clock } }: Saved) =>
  /^[\w-]{1,40}$/.test(id) && actions.length <= MAX_ACTIONS && [...left, turn, clock?.game ?? 0, clock?.turn ?? 0].every((ms) => ms <= DAY);
const clean = <T extends Saved>(g: T): T => ({
  ...g,
  setup: { ...g.setup, seats: g.setup.seats.map((s) => (s.kind === 'human' ? person(s.name) : s.kind === 'remote' ? { ...s, name: cleanName(s.name) } : s)) as Setup['seats'] },
});

function read(x: Record<string, unknown>): Archive {
  const games = part(records, x.records).filter(isSane).slice(0, MOST_GAMES).map(clean);
  const said = part(remarks, x.remarks);
  const waiting = part(saved, x.game);
  const days = part(daily, x.daily);
  const chosen = part(choice, x.choice);
  const book: Book = {
    settings: part(settings, x.settings),
    choice: { ...chosen, names: chosen.names.map(cleanName) as Choice['names'] },
    records: games,
    remarks: Object.fromEntries(games.filter(({ id }) => Object.hasOwn(said, id) && cleanRemark(said[id])).map(({ id }) => [id, cleanRemark(said[id])])),
    // Between two devices a game goes on by other ways.
    game: waiting && isSane(waiting) && waiting.setup.seats.every((s) => s.kind !== 'remote') ? clean(waiting) : null,
    position: part(draft, x.position),
    past: Object.fromEntries(Object.entries(part(past, x.past)).filter(([k]) => /^(far|here) /.test(k) && cleanName(whoIn(k).name) === whoIn(k).name)),
    tally: Object.fromEntries(Object.entries(part(tally, x.tally)).filter(([k]) => /\.[1-6]$/.test(k) && (k.startsWith('own.') || presetById(k.slice(0, -2))))),
    streak: part(streak, x.streak),
    learned: part(learned, x.learned),
    solved: part(solved, x.solved),
    tried: part(tried, x.tried),
    // From a device that is wrong about the date, there would be no puzzle of the day until that date had come.
    daily: days.last <= dayOf(new Date()) + 1 && days.run <= 3650 ? days : daily.usual,
    name: cleanName(part(myName, x.name)),
  };
  const at = typeof x.at === 'number' ? Math.min(x.at, Date.now()) : Date.now();
  return { at, lang: isLang(x.lang) ? x.lang : null, book, strange: (Array.isArray(x.records) ? x.records.length : 0) - games.length };
}

/** How much there is to it, for whoever looks at it. */
export const amount = ({ records, game, solved }: Pick<Book, 'records' | 'game' | 'solved'>) => ({
  games: records.length + (game && !records.some((r) => r.id === game.id) ? 1 : 0),
  puzzles: Object.keys(solved).length,
});
/** The same of what lies here, and whether there is anything at all. */
export const here = () => ({ ...amount({ records: records.value, game: saved.value, solved: solved.value }), any: PARTS.some((k) => JSON.stringify(SHELF[k].value) !== JSON.stringify(SHELF[k].usual)) });

// ---- putting it with what is here ----

export interface Came {
  /** new here, or further on than they were */
  games: number;
  puzzles: number;
  /** Not everything in it was here already. */
  any: boolean;
  /** It had other settings or other rules of one's own, and what was chosen here was left alone. */
  stays: boolean;
  /** Gives everything back that has not changed again since. */
  undo(): void;
}

/** Settings that belong together. How fine the picture is and how hard the machine may work is for each machine to say. */
const GROUPS: (keyof Settings)[][] = [['scene', 'season'], ['pieces'], ['effects', 'ambience', 'mute'], ['help'], ['aim'], ['names'], ['balance'], ['haptics'], ['still']];
const settle = (a: Settings, b: Settings): Settings =>
  Object.assign({}, a, ...GROUPS.filter((g) => g.every((k) => a[k] === settings.usual[k])).map((g) => Object.fromEntries(g.map((k) => [k, b[k]]))));

/** Rules of one's own begin as a copy of a shipped set. */
const isShipped = (r: RuleSpec) => PRESETS.some((p) => `${encodeRule(p.engine)}` === `${encodeRule(r)}`);
const isUntouched = ({ own, ...rest }: Choice) => isShipped(own) && Object.entries(rest).every(([k, v]) => `${v}` === `${choice.usual[k as keyof Choice]}`);
const choose = (a: Choice, b: Choice): Choice =>
  isUntouched(b) ? a : isUntouched(a) ? b : { ...a, ...(isShipped(a.own) && !isShipped(b.own) && { own: b.own }), ...(!a.names.some(Boolean) && { names: b.names }) };

/** Two runs of days that touch are one. */
function join(a: Book['daily'], b: Book['daily']): Book['daily'] {
  const [early, late] = b.last > a.last ? [a, b] : [b, a];
  const eve = late.last - late.run;
  const run = late.last - (early.run && early.last >= eve ? Math.min(eve, early.last - early.run) : eve);
  return { ...late, run, best: Math.max(a.best, b.best, run), ...((a.days || b.days) && { days: { ...b.days, ...a.days } }) };
}

const union = <T>(a: Record<string, T>, b: Record<string, T>, both: (a: T, b: T) => T): Record<string, T> => ({
  ...a,
  ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Object.hasOwn(a, k) ? both(a[k], v) : v])),
});

/** When each game got into the book. One that was copied in may be much older than the day it came. */
function entries(book: GameRecord[]): [GameRecord, number][] {
  let at = -Infinity;
  return [...book].reverse().map((r): [GameRecord, number] => [r, (at = Math.max(at, r.date))]).reverse();
}
/** Of a game that is in both books the later copy counts, with what only the other one can tell. Each book keeps its order. */
function bind(a: GameRecord[], b: GameRecord[]): GameRecord[] {
  const [ours, theirs] = [a, b].map((book) => new Map(book.map((r) => [r.id, r])));
  return [
    ...entries(a).filter(([r]) => !(theirs.get(r.id)?.date! > r.date)),
    ...entries([...theirs.values()]).filter(([r]) => !(ours.get(r.id)?.date! >= r.date)),
  ]
    .sort(([, x], [, y]) => y - x)
    .map(([r]) => {
      const copies = [ours.get(r.id), theirs.get(r.id)];
      return copies.reduce(carriedOver, !r.kept && copies.some((x) => x?.kept) ? { ...r, kept: true } : r);
    });
}

const isOver = (r: GameRecord) => r.result.how !== 'open';
/** Whether all that was played in `other` was played in `g`, too, and how much more. -1 if they went different ways. */
const beyond = (g: Saved, other: Saved) => (other.actions.every((a, i) => a === g.actions[i]) ? g.actions.length - other.actions.length : -1);
const isBare = (g: Saved) => !g.actions.length && !g.start;

/** One game can wait to be played on. Another goes into the book, broken off. */
function games(a: Book, b: Book, at: number): Pick<Book, 'records' | 'game'> {
  let records = bind(a.records, b.records);
  let { game } = a;
  const inBook = ({ id }: Saved) => records.find((r) => r.id === id);
  if (b.game && !isBare(b.game)) {
    const { turn, ...rest } = b.game;
    const g = { ...rest, id: rest.id ?? at.toString(36) };
    const known = inBook(g);
    if (known && (isOver(known) || beyond(known, g) >= 0)) {
      // It was played on here since.
    } else if (!game || isBare(game) || (game.id === g.id && beyond(g, game) > 0)) game = { ...g, turn };
    else if (game.id !== g.id && !isScrap(g)) records = bind(records, [{ ...g, date: at, result: { winner: 2, how: 'open' } }]);
  }
  // The one that waits here may have been played on there.
  const known = game && inBook(game);
  if (game && known && beyond(known, game) >= (isOver(known) ? 0 : 1)) {
    const { setup, actions, left, hints, undos, id, start } = known;
    game = isOver(known) ? null : { setup, actions, left, hints, undos, id, start };
  }
  return { records, game };
}

/**
 * How people fared in games that are in neither book any more. Of those only the numbers are left, and nobody knows
 * which of them are still in the other book, so nobody gets more than the longer of both counts says.
 */
function older(a: Book, b: Book, both: GameRecord[]): Scores {
  const [ours, theirs, now] = [scored(a.records, a.past), scored(b.records, b.past), scored(both)];
  const none = { won: 0, lost: 0, drawn: 0, at: 0 };
  const all = Object.keys({ ...ours, ...theirs }).map((k) => {
    const [x, y, z] = [ours[k] ?? theirs[k], theirs[k] ?? ours[k], now[k] ?? none];
    const rest = (n: 'won' | 'lost' | 'drawn') => Math.max(0, Math.max(x[n], y[n]) - z[n]);
    return [k, { won: rest('won'), lost: rest('lost'), drawn: rest('drawn'), at: Math.max(x.at, y.at) }] as const;
  });
  return Object.fromEntries(all.filter(([, s]) => s.won || s.lost || s.drawn));
}

/** Puts an archive with what is here. Nothing goes away that is here, and the same archive a second time changes nothing. */
export function merge({ at, lang: tongue, book: b }: Archive): Came | 'full' {
  const a = Object.fromEntries(PARTS.map((k) => [k, SHELF[k].value])) as Book;
  const done = union(a.solved, b.solved, (x, y) => (x.at <= y.at ? better(x, y) : better(y, x)));
  const book = games(a, b, at);
  const both: Book = {
    ...book,
    past: older(a, b, book.records),
    // Two people may write something else on the same page. What was written here stays.
    remarks: union(a.remarks, b.remarks, (x) => x),
    settings: settle(a.settings, b.settings),
    choice: choose(a.choice, b.choice),
    position: a.position?.cells.some(Boolean) ? a.position : (b.position ?? a.position),
    // Which games were counted on both sides nobody knows.
    tally: union(a.tally, b.tally, (x, y) => x.map((n, i) => Math.max(n, y[i])) as Tally[string]),
    streak: { now: a.streak.now || b.streak.now, best: Math.max(a.streak.best, b.streak.best) },
    learned: union(a.learned, b.learned, (x, y) => x || y),
    solved: done,
    tried: Object.fromEntries(Object.entries(union(a.tried, b.tried, (x, y) => ({ tries: Math.max(x.tries, y.tries), help: Math.max(x.help, y.help) }))).filter(([id]) => !Object.hasOwn(done, id))),
    daily: join(a.daily, b.daily),
    name: a.name || b.name,
  };
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  const changed = PARTS.filter((k) => !same(a[k], both[k]));
  // The game may since have written the same once more.
  const turn = (from: Book, to: Book) =>
    batch(() => {
      for (const k of changed) if (same(SHELF[k].value, from[k])) (SHELF[k] as Kept<unknown>).value = to[k];
    });
  const speech = lang.value;
  const taught = !!tongue && !chosenLang();
  const undo = () => {
    turn(both, a);
    if (taught) void speak(speech);
  };
  turn(a, both);
  if (!changed.every((k) => SHELF[k].isSafe())) {
    undo();
    return 'full';
  }
  if (taught) void speak(tongue);
  const had = new Set(a.records.map((r) => `${r.id} ${r.date}`));
  return {
    games: both.records.filter((r) => !had.has(`${r.id} ${r.date}`)).length + (both.game && both.game.id !== a.game?.id && !both.records.some((r) => r.id === both.game!.id) ? 1 : 0),
    puzzles: Object.keys(done).length - Object.keys(a.solved).length,
    any: changed.length > 0,
    stays: GROUPS.flat().some((k) => both.settings[k] !== b.settings[k]) || (!isShipped(b.choice.own) && `${encodeRule(both.choice.own)}` !== `${encodeRule(b.choice.own)}`),
    undo,
  };
}
