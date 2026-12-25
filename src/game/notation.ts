// A game written down in two ways: as text that people read, write and pass on, described in
// docs/notation.md, and as a code short enough to sit inside a link.
import type { Level } from '../engine/ai';
import { at, END_FEW, END_STUCK, fromOf, kindOf, mkMove, MOVE, Phase, PLACE, TAKE, toOf, type Effect, type Engine, type Refusal, type Side, type View } from '../engine/engine';
import { encodeRule, fillHands, isSmall, presetById, RULE_RANGES, SMALL_RANGES, type RuleSpec } from '../engine/rules';
import { T, type Text } from '../i18n';
import { fingerprint } from '../net/fingerprint';
import { cleanName, MAX_ACTIONS } from '../net/protocol';
import { LEVELS, notate, pointName } from '../ui/words';
import { cleanRemark, person, type Ending, type Result, type Seat, type Setup } from './store';

/** A game that is over or was broken off, wherever it came from. A `GameRecord` is one. */
export interface Game {
  setup: Setup;
  actions: number[];
  result: Result;
  /** ms since 1970, or 0 if nobody wrote it down */
  date: number;
  /** what it began from, as the engine saves it, if that was not the empty board */
  start?: number[];
  /** somebody else's: the human in it is not the person looking at this screen */
  foreign?: boolean;
  /** what somebody wrote about it. In the book that has a place of its own, see store.ts, and links leave it out */
  remark?: string;
}

/** Whether there is a position in it and nothing played from there. That is how a position is passed on. */
export const isUnplayed = (g: Pick<Game, 'start' | 'actions'>) => !!g.start && !g.actions.length;

/** A placement or a move with the captures it earned, or one side's part of the exchange. */
export interface Turn {
  side: Side;
  phase: Phase;
  /** its actions run from `from` up to, but not including, `to` */
  from: number;
  to: number;
}

export interface Played {
  action: number;
  side: Side;
  phase: Phase;
  /** a stone of one's own was given up, so that the enemy could move */
  yielding: boolean;
  effect: Effect;
}

export function turnsOf(steps: Pick<Played, 'action' | 'side' | 'phase'>[]): Turn[] {
  const turns: Turn[] = [];
  steps.forEach(({ action, side, phase }, i) => {
    const t = turns.at(-1);
    if (t && kindOf(action) === TAKE && t.side === side && t.phase === phase) t.to = i + 1;
    else turns.push({ side, phase, from: i, to: i + 1 });
  });
  return turns;
}

function setOut(e: Engine, rule: RuleSpec, start?: number[]) {
  e.setRule(rule);
  if (!start) return;
  e.load(Uint8Array.from(start));
  const { phase, side, hand, pending } = e.view();
  if (!e.actions().length || (phase === Phase.Place && !pending && !hand[side])) throw new RangeError('nothing can be played from this position');
}

/**
 * What there is to put on the table for a game. Nothing but an empty board, if it was put away by another
 * version and began from a position that this engine does not take.
 */
export function layout(e: Engine, { setup, start, actions }: Pick<Game, 'setup' | 'start' | 'actions'>): { start: Uint8Array | null; actions: number[] } {
  try {
    setOut(e, setup.rule, start);
    return { start: start ? Uint8Array.from(start) : null, actions };
  } catch {
    e.setRule(setup.rule);
    return { start: null, actions: [] };
  }
}

/** Plays a game on `e`, up to its end or up to the first action that breaks a rule. */
export function replay(e: Engine, g: Pick<Game, 'setup' | 'start' | 'actions'>): Played[] {
  const steps: Played[] = [];
  for (const action of layout(e, g).actions) {
    const { side, phase, yielding } = e.view();
    const effect = e.apply(action);
    if (!effect) break;
    steps.push({ action, side, phase, yielding, effect });
  }
  return steps;
}

/** How the rules ended the game on `e`, or null if they have not. */
export function ruling(e: Engine): Result | null {
  const { phase, winner, end } = e.view();
  return phase === Phase.Over ? { winner: winner as Side | 2, how: end === END_FEW ? 'few' : end === END_STUCK ? 'stuck' : 'quiet' } : null;
}

/** The shipped rule set that a game was played by, unless it has changed since. */
function shipped({ ruleId, rule }: Setup) {
  const p = ruleId && presetById(ruleId);
  return p && String(encodeRule(p.engine)) === String(encodeRule(rule)) ? p : null;
}

// ---- players ----

const isMe = (s: string) => /^(我|你|人|me|you)$/i.test(s);
/**
 * Two who sat at one device and gave a name go on paper and into a link as two people from elsewhere, the only
 * ones whose names older versions know. Neither of them is "me", and by that they are told apart again.
 */
const apart = (seats: Setup['seats']): Setup['seats'] =>
  seats.every((s) => s.kind === 'human') && seats.some((s) => s.kind === 'human' && s.name)
    ? (seats.map((s) => (s.kind !== 'human' || isMe(s.name ?? '') ? { kind: 'human' } : { kind: 'remote', name: s.name ?? '' })) as Setup['seats'])
    : seats;
const together = (seats: Setup['seats']): Setup['seats'] => (seats.every((s) => s.kind === 'remote') ? (seats.map((s) => person(s.kind === 'remote' ? s.name : '')) as Setup['seats']) : seats);

// ---- rules ----

type Count = { [K in keyof RuleSpec]: RuleSpec[K] extends number ? K : never }[keyof RuleSpec];

/** What a rule set says besides board, hands and diagonals. The least is 0 unless given. */
const FIELDS: [key: Count, most: number, least?: number][] = [
  ['centerFirst', 1],
  ['noCorners', 1],
  ['placeMode', 3],
  ['press', 2],
  ['pressBonus', 1],
  ['pressFirst', 2],
  ['moveFirst', 2],
  ['slide', 1],
  ['palace', 1],
  ['square', 9],
  ['lineEdge', 9],
  ['lineInner', 9],
  ['tigerBig', 9],
  ['tigerSmall', 9],
  ['protect', 2],
  ['loseBelow', 32, 1],
  ['stuck', 2],
  ['quiet', 100],
  ['quietResult', 2],
  ['repeat', 2],
  ['surround', 1],
];
const [LEAST, MOST] = RULE_RANGES.cols;
const HAND = RULE_RANGES.hand[1];
const DIAGS = 6;
const GAIN = 9;

/** Squares take one, and whoever cannot make any has lost. All else is off, and the stones fill the board. */
const bare = (cols: number, rows: number) =>
  ({ ...Object.fromEntries(FIELDS.map(([k]) => [k, 0])), ...fillHands({ cols, rows } as RuleSpec), square: 1, loseBelow: 4, diag: Array(DIAGS).fill(0) }) as RuleSpec;

/** The board, the hands, and whatever differs from the bare rules. */
function spell(r: RuleSpec): string {
  const usual = bare(r.cols, r.rows);
  const rest = FIELDS.filter(([k]) => r[k] !== usual[k]).map(([k]) => `${k}=${r[k]}`);
  if (r.diag.some(Boolean)) rest.push(`diag=${r.diag}`);
  return [`${r.cols}x${r.rows}`, `hand=${r.hand}`, ...rest].join(' ');
}

function unspell(text: string, size: RegExpExecArray, line: number): RuleSpec {
  const [cols, rows] = [+size[1], +size[2]];
  if (Math.min(cols, rows) < LEAST || Math.max(cols, rows) > MOST) throw onLine(line, T('棋盘只能是 {least} 到 {most} 道线', 'a board has {least} to {most} lines each way', { least: LEAST, most: MOST }));
  const r = bare(cols, rows);
  for (const [whole, key, value] of text.matchAll(/([a-z]+)\s*=\s*(\d+(?:\s*,\s*\d+)*)/gi)) {
    const n = value.split(',').map(Number);
    const within = (length: number, least: number, most: number) => n.length === length && n.every((v) => v >= least && v <= most);
    const field = FIELDS.find(([k]) => k.toLowerCase() === key.toLowerCase());
    if (/^hand$/i.test(key) && within(2, 1, HAND)) r.hand = [n[0], n[1]];
    else if (/^diag$/i.test(key) && within(DIAGS, 0, GAIN)) r.diag = n;
    else if (field && within(1, field[2] ?? 0, field[1])) r[field[0]] = n[0];
    else throw onLine(line, T('规矩里的 {text} 看不懂', 'cannot make sense of {text} in the rules', { text: whole }));
  }
  return r;
}

// ---- text ----

const WORDS = {
  title: { zh: '丢方棋谱', en: 'Diufang game' },
  position: { zh: '丢方残局', en: 'Diufang position' },
  turn: { zh: '该谁', en: 'To play' },
  own: { zh: '自家规矩', en: 'House rules' },
  engine: { zh: '机器', en: 'engine' },
  me: { zh: '我', en: 'Me' },
};
const PHASES: Text[] = [
  { zh: '丢子', en: 'Placing' },
  { zh: '逼子', en: 'Exchange' },
  { zh: '走子', en: 'Moving' },
];
const WINNERS: Text[] = [
  { zh: '先手赢', en: 'first player won' },
  { zh: '后手赢', en: 'second player won' },
  { zh: '和棋', en: 'draw' },
];
const ENDINGS: Record<Ending, Text> = {
  few: { zh: '对家子不够了', en: 'opponent had too few stones' },
  stuck: { zh: '对家没路走了', en: 'opponent had no moves left' },
  quiet: { zh: '谁也掐不动谁', en: 'nobody could take any more' },
  resign: { zh: '对家认输', en: 'opponent resigned' },
  time: { zh: '时间到了', en: 'time was up' },
  slow: { zh: '一步超时', en: 'one move took too long' },
  agreed: { zh: '说和', en: 'agreed' },
  open: { zh: '没下完', en: 'unfinished' },
};
const says = (s: string, t: Text) => s.includes(t.zh) || s.toLowerCase().includes(t.en.toLowerCase());

/** The first name of each header line is the one that is written; all of them are understood. */
const HEAD = {
  rule: [{ zh: '规矩', en: 'Rules' }, { zh: '规则', en: 'Rule' }],
  first: [{ zh: '先手', en: 'First' }, { zh: '先', en: 'First player' }],
  second: [{ zh: '后手', en: 'Second' }, { zh: '后', en: 'Second player' }],
  date: [{ zh: '日期', en: 'Date' }, { zh: '时间', en: 'Time' }],
  result: [{ zh: '结果', en: 'Result' }, { zh: '胜负', en: 'Outcome' }],
  remark: [{ zh: '备注', en: 'Note' }, { zh: '注', en: 'Remark' }],
  start: [{ zh: '摆法', en: 'Position' }],
} satisfies Record<string, Text[]>;
type Head = keyof typeof HEAD;
/** What such a text looks like, for whoever is about to paste one. */
export const EXAMPLE = {
  zh: '规矩：五方\n1. c3   2. b2\n3. c4   4. d4xc3',
  en: 'Rules: Little Five\n1. c3   2. b2\n3. c4   4. d4xc3',
};

/** Whether a line could hold moves. One with neither a point nor a turn number on it is a heading or a comment. */
const isMoves = (plain: string) => /[a-z]\d/.test(plain) || /^\s*\d+\s*[.)、]\s*\S/.test(plain);
/** A remark may stand in brackets, which are not a part of it. */
const remarkIn = (typed: string) => cleanRemark(/^[(（](?![^(（]*[)）].)(.*)[)）]$/u.exec(typed.trim())?.[1] ?? typed);
/**
 * It does so where it speaks of points: versions that do not know this line skip whatever is in brackets, and would
 * take the rest for moves. They know no brackets inside of brackets, so those give way to others. And it does so where
 * its beginning or its end would not be taken for a part of it.
 */
function bracketed(remark: string, lang: 'zh' | 'en'): string {
  const moves = isMoves(plain(remark));
  if (!moves && !remark.startsWith('*') && remarkIn(remark) === remark) return remark;
  const others = (c: string) => c.normalize('NFKC').replace(/[([{]/g, '〔').replace(/[)\]}]/g, '〕');
  const text = moves ? Array.from(remark, (c) => (/[()[\]{}]/.test(c.normalize('NFKC')) ? others(c) : c)).join('') : remark;
  return lang === 'zh' ? `（${text}）` : `(${text})`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** An empty point, a stone of either side, and a dead one. */
const SIGNS = { zh: '＋○●＊', en: '＋ＯＸ＊' };
/** Full-width forms, every one as wide as the next in whatever font a message is shown. */
const wide = (s: string) => s.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).replace(/ /g, '\u3000');

/** The board drawn in letters, for people. Whoever reads it for the machine takes it for a remark. */
function drawn({ cells, stones, hand }: View, rule: RuleSpec, lang: 'zh' | 'en'): string[] {
  const { cols, rows } = rule;
  const edge = String(rows).length;
  const signs = SIGNS[lang];
  const letters = Array.from({ length: cols }, (_, c) => pointName(c, rule)[0]).join('');
  const side = (s: Side) => {
    const [name, on, off] = [HEAD[s ? 'second' : 'first'][0][lang], stones[s], hand[s]];
    return lang === 'zh' ? `${signs[s + 1]} ${name}，盘上 ${on} 子${off ? `，手里 ${off} 子` : ''}` : `${signs[s + 1]} ${name}, ${on} on the board${off ? `, ${off} in hand` : ''}`;
  };
  return [
    ...Array.from({ length: rows }, (_, r) => wide(String(rows - r).padStart(edge)) + Array.from(cells.slice(r * cols, (r + 1) * cols), (c) => signs[Math.min(c, 3)]).join('')),
    wide(' '.repeat(edge) + letters),
    '',
    side(0),
    side(1),
    ...(cells.includes(3) ? [`${signs[3]} ${lang === 'zh' ? '死子' : 'a dead stone'}`] : []),
  ];
}

/** The game as text in one of the two languages that this format has. */
export function write(e: Engine, g: Game, lang: 'zh' | 'en'): string {
  const { rule, seats } = g.setup;
  const lines: string[] = [];
  const line = (name: Text, value: string) => lines.push(name[lang] + (lang === 'zh' ? '：' : ': ') + value);
  const put = (h: Head, value: string) => line(HEAD[h][0], value);
  const aside = (s: string) => (lang === 'zh' ? `（${s}）` : ` (${s})`);

  const set = shipped(g.setup);
  const byRules = () => put('rule', set ? set[lang].name + aside(set.id) : WORDS.own[lang] + aside(spell(rule)));
  const fromThere = () => g.start && put('start', digits(code((t) => position(t, rule, g.start))));
  if (isUnplayed(g)) {
    replay(e, g);
    const v = e.view();
    lines.push(WORDS.position[lang], '');
    byRules();
    line(WORDS.turn, HEAD[v.side ? 'second' : 'first'][0][lang] + aside(PHASES[v.phase][lang]));
    lines.push('', ...drawn(v, rule, lang), '');
    fromThere();
    return lines.join('\n') + '\n';
  }

  lines.push(WORDS.title[lang], '');
  byRules();
  apart(seats).forEach((s, i, all) => {
    const head = i ? 'second' : 'first';
    if (s.kind === 'ai') put(head, LEVELS[s.level].name[lang] + aside(WORDS.engine[lang]));
    else if (s.kind === 'remote') put(head, s.name || '?');
    else if (!g.foreign && all[1 - i].kind !== 'human') put(head, WORDS.me[lang]);
  });
  if (g.date) {
    const d = new Date(g.date);
    put('date', `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`);
  }
  const why = ENDINGS[g.result.how][lang];
  put('result', g.result.how === 'open' ? why : WINNERS[g.result.winner][lang] + aside(why));
  if (g.remark) put('remark', bracketed(g.remark, lang));
  fromThere();

  const turns = turnsOf(replay(e, g));
  let column = 0;
  turns.forEach((t, i) => {
    if (t.phase !== turns[i - 1]?.phase) {
      lines.push('', PHASES[t.phase][lang]);
      column = 0;
    }
    const s = `${`${i + 1}.`.padEnd(5)}${notate(g.actions.slice(t.from, t.to), rule)}`;
    if (column++ % 2) lines[lines.length - 1] = `${lines[lines.length - 1].padEnd(18)}  ${s}`;
    else lines.push(s);
  });
  return lines.join('\n') + '\n';
}

/** What is wrong with a text, in words for whoever wrote it. */
export class NotationError extends Error {
  constructor(
    readonly text: Text,
    /** counted from 1; 0 if it is about the whole */
    readonly line = 0,
  ) {
    super(text.en);
  }
}
/** `at`: the turn that is meant, if the line holds several. */
const onLine = (line: number, why: Text, at?: string) =>
  new NotationError(at ? T('第 {line} 行，{at}：{why}', 'Line {line}, {at}: {why}', { line, at, why }) : T('第 {line} 行，{why}', 'Line {line}: {why}', { line, why }), line);

/** Full-width forms, capitals, other dashes and other crosses all count as the plain character. */
const plain = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212\u2192~]/g, '-')
    .replace(/[×✕✖掐吃提]/g, 'x');

interface Point {
  name: string;
  col: number;
  /** as people count: from 1, starting at the near side */
  row: number;
}
/** One thing that was done, as somebody wrote it down. */
interface Entry {
  kind: number;
  points: Point[];
  text: string;
  line: number;
}

/** A point, a dash, a cross, a turn number; then what may be skipped: remarks in brackets, separators, praise and blame. */
const TOKEN = /([a-z])(\d+)|([-x])|(第?\s*\d+\s*[手步]?\s*[.):、。]*)|[([{][^([{)\]}]*[)\]}]|[\s,;.、。|>*`_!?]+|(\S+)/gu;

/** For words that nobody can read, and that may go on for pages. */
const short = (s: string) => (s.length > 24 ? `${s.slice(0, 20)}…` : s);

function readTurns(lines: { text: string; line: number }[]): Entry[] {
  const marks = lines.flatMap(({ text, line }) =>
    [...text.matchAll(TOKEN)].flatMap(([word, col, row, sign, number, junk]) => {
      if (junk) throw onLine(line, T('“{text}”看不懂', 'cannot read “{text}”', { text: short(junk) }));
      const point: Point | null = col ? { name: word, col: col.charCodeAt(0) - 97, row: +row } : null;
      return point || sign || number ? [{ word: number ? '' : word, point, line }] : [];
    }),
  );
  const out: Entry[] = [];
  for (let i = 0; i < marks.length; ) {
    const [a, b, c] = marks.slice(i, i + 3);
    // Turn numbers are not checked, but nothing reaches across one.
    if (!a.word) {
      i++;
      continue;
    }
    const [kind, points, length] = a.point ? (b?.word === '-' ? [MOVE, [a.point, c?.point], 3] : [PLACE, [a.point], 1]) : [TAKE, [a.word === 'x' ? b?.point : null], 2];
    const text = marks.slice(i, i + length).map((m) => m.word).join('');
    if (points.some((p) => !p)) throw onLine(a.line, T('“{text}”没写完', '“{text}” is not complete', { text }));
    out.push({ kind, points: points as Point[], text, line: a.line });
    i += length;
  }
  return out;
}

const WHY: Partial<Record<Refusal, Text>> = {
  empty: { zh: '这搭没有子', en: 'there is no stone there' },
  own: { zh: '这是自己的子', en: 'that stone belongs to the same player' },
  enemy: { zh: '这是对家的子', en: 'that stone belongs to the other player' },
  formed: { zh: '这子在方里头，还有散子就掐不得', en: 'that stone is part of a square, and there are loose ones to take' },
  formedAlways: { zh: '成了方的子，这套规矩里掐不得', en: 'with these rules a stone in a square is safe' },
  dead: { zh: '这搭是死子', en: 'a dead stone lies there' },
  occupied: { zh: '这搭已经有子了', en: 'there is a stone there already' },
  centre: { zh: '头一子要丢在正当中', en: 'the first stone goes in the very centre' },
  corner: { zh: '四个角不丢子', en: 'the corners are not used' },
  blocked: { zh: '这子动不了', en: 'that stone has nowhere to go' },
};

/** Why an action that was written down cannot be played. */
function whyNot(e: Engine, a: number, rule: RuleSpec): Text {
  const v = e.view();
  const kind = kindOf(a);
  if (v.phase === Phase.Over) return { zh: '棋到这搭已经完了', en: 'the game is already over here' };
  if (kind === TAKE && !v.pending) return { zh: '没成方，掐不得', en: 'nothing was completed, so nothing can be taken' };
  if (kind !== TAKE && v.pending) return T('得先写掐了哪{n, plural, =1 {一} other {几}}子', 'the stones taken have to come first, each with an x', { n: v.pending });
  if (kind === PLACE && v.phase === Phase.Move) return { zh: '子已经丢完了，要写从哪搭走到哪搭', en: 'placing is over; a move needs two points, such as c3-c4' };
  if (kind === MOVE && v.phase === Phase.Place) return { zh: '子还没丢完，走不得', en: 'nothing can move before placing is over' };
  const why = e.reason(kind === MOVE ? fromOf(a) : toOf(a));
  if (why) return WHY[why]!;
  const point = pointName(toOf(a), rule);
  return v.cells[toOf(a)] ? T('{point} 已经有子了', 'there is a stone on {point} already', { point }) : T('走不到 {point}', 'it cannot get to {point}', { point });
}

type Rules = Pick<Setup, 'ruleId' | 'rule'>;

/** Plays what was written, as far as it goes. */
function attempt(e: Engine, entries: Entry[], setup: Rules, start?: number[]) {
  const { rule } = setup;
  setOut(e, rule, start);
  const actions: number[] = [];
  let error: NotationError | null = null;
  for (const { kind, points, text, line } of entries) {
    const off = points.find((p) => p.col >= rule.cols || p.row < 1 || p.row > rule.rows);
    if (off) {
      error = onLine(line, T('棋盘上没有 {point}', 'there is no {point} on this board', { point: off.name }));
      break;
    }
    const [p, q] = points.map((p) => (rule.rows - p.row) * rule.cols + p.col);
    const a = kind === MOVE ? mkMove(p, q) : kind | at(p);
    const why = e.actions().includes(a) ? null : whyNot(e, a, rule);
    if (why) {
      error = onLine(line, why, text);
      break;
    }
    e.apply(a);
    actions.push(a);
  }
  return { setup, start, actions, error, end: ruling(e) };
}

/** In the order in which they came, so that a text without rules is always taken for the same. */
const presets = (): Rules[] => SETS.map((id) => ({ ruleId: id, rule: presetById(id)!.engine }));

/** Capitals and the two kinds of apostrophe make no difference to a name. */
const alike = (s: string) => s.toLowerCase().replace(/’/g, "'");

function readRule(s: string, line: number): Rules {
  const size = /(?:^|\D)(\d{1,2})\s{0,9}[x×*]\s{0,9}(\d{1,2})/i.exec(s);
  if (size && /=/.test(s)) return { ruleId: null, rule: unspell(s, size, line) };
  const given = alike(s);
  const names = (id: string | null) => {
    const p = presetById(id!)!;
    return [p.id, p.zh.name, p.en.name].map(alike);
  };
  const all = presets();
  // 五方 is a part of 十五方, so the longest name that is there is the one that is meant.
  const named = all.map((p) => ({ p, length: Math.max(...names(p.ruleId).map((n) => (given.includes(n) ? n.length : 0))) })).sort((a, b) => b.length - a.length)[0];
  const set = named.length ? named.p : all.find((p) => given.length > 1 && names(p.ruleId).some((n) => n.includes(given)));
  if (set) return set;
  if (size) return { ruleId: null, rule: unspell(s, size, line) };
  throw onLine(line, T('没听过“{name}”这套规矩', 'no rules here are called “{name}”', { name: s }));
}

function readSeat({ text: s, typed }: Line = { text: '', typed: '', line: 0 }): Seat {
  if (!s || isMe(s)) return { kind: 'human' };
  const level = says(s, WORDS.engine) && ([1, 2, 3, 4, 5, 6] as Level[]).find((l) => says(s, LEVELS[l].name));
  return level ? { kind: 'ai', level } : { kind: 'remote', name: s === '?' ? '' : cleanName(typed) };
}

function readDate(s = ''): number {
  const m = /(\d{4})\D+(\d{1,2})\D+(\d{1,2})(?:\D+(\d{1,2})\D(\d{2}))?/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 12), +(m[5] ?? 0)).getTime() : 0;
}

/** Only for games that did not end by the rules: those speak for themselves. */
function readResult(s = ''): Result {
  const [who] = s.split('(');
  const winner = /先|first/i.test(who) ? 0 : /后|second/i.test(who) ? 1 : 2;
  if (says(s, ENDINGS.slow)) return { winner, how: 'slow' };
  if (/时间|超时|time/i.test(s)) return { winner, how: 'time' };
  if (winner < 2) return { winner, how: 'resign' };
  return { winner, how: /和|draw|agree/i.test(s) ? 'agreed' : 'open' };
}

/** No game takes more letters than this. Whatever is longer is something else. */
export const LONGEST = 200_000;

/** What stands behind a colon at the head of a game. */
interface Line {
  /** with every full-width form made plain */
  text: string;
  /** letter for letter, for what is somebody's own */
  typed: string;
  line: number;
}

/** Reads what `write` wrote, or what somebody typed by hand. Throws a `NotationError`. */
export function read(e: Engine, source: string): Game {
  if (source.length > LONGEST) throw new NotationError({ zh: '这太长了，不像是棋谱', en: 'This is too long to be a game' });
  const head: Partial<Record<Head, Line>> = {};
  const body: { text: string; line: number }[] = [];
  source.split(/\r\n?|\n/).forEach((raw, i) => {
    const line = i + 1;
    const s = raw.normalize('NFKC');
    const colon = s.indexOf(':');
    const label = s.slice(0, Math.max(0, colon)).replace(/^[\s>*]+/, '').trim();
    const value = s.slice(colon + 1).replace(/^[\s*]+/, '').trim();
    const named = label !== '' && !/\d/.test(label);
    const key = (Object.keys(HEAD) as Head[]).find((k) => HEAD[k].some((t) => t.zh === label || t.en.toLowerCase() === label.toLowerCase()));
    if (key) {
      // The longest that `write` makes has fewer than 300 letters. A remark is cut where it gets too long.
      if (value.length > 999 && key !== 'remark') throw onLine(line, T('这太长了，不像是棋谱', 'this is too long to be a game'));
      head[key] ??= { text: value, typed: raw.slice(raw.search(/[:：﹕︓]/) + 1).replace(/^[\s*]+/, ''), line };
      return;
    }
    const text = plain(named && value ? value : s);
    if (isMoves(text)) body.push({ text, line });
  });

  const entries = readTurns(body);
  if (!entries.length && !head.start) throw new NotationError({ zh: '这里头没有棋步', en: 'There are no moves in this' });
  // Without a name, it was played by the rules it obeys, and best by those that end where it ends.
  const sets = head.rule ? [readRule(head.rule.text, head.rule.line)] : presets();
  const tries = sets.flatMap((s) => {
    try {
      return [attempt(e, entries, s, head.start && decode(undigits(head.start.text), (t) => position(t, s.rule)).value)];
    } catch {
      return [];
    }
  });
  if (!tries.length) throw onLine(head.start!.line, T('这个摆法对不上棋盘', 'this position does not fit the board'));
  const good = tries.filter((t) => !t.error);
  const best = good.find((t) => t.end) ?? good[0];
  if (!best) throw tries.reduce((a, b) => (b.actions.length > a.actions.length ? b : a)).error!;
  const remark = head.remark && remarkIn(head.remark.typed);
  return {
    setup: { ...best.setup, seats: together([readSeat(head.first), readSeat(head.second)]), clock: null },
    actions: best.actions,
    result: best.end ?? readResult(head.result?.text),
    date: readDate(head.date?.text),
    start: best.start,
    ...(remark && { remark }),
  };
}

// ---- code ----
//
// The whole game is one large number. Every choice in it multiplies the number by as much as
// the choice is worth: an action is not named but counted off among the legal ones, so one
// out of five costs less than one out of forty, and nothing is rounded up to whole bits.
// Likely actions get a larger share of the number and cost less still. What is likely and in
// which order things are counted is part of the format, and must stay as it is, or links
// that people have kept will no longer open.

/** The first letter stands for 谱. A new format takes a new one. */
const LETTER = 'P';
const CHECK = 2;
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
/** Only ever add at the end. */
const SETS = ['qifang', 'wufang', 'qiafang', 'ningxia', 'xinjiang', 'yanan', 'liuzhou', 'wuhu', 'dabian', 'weifang', 'shiwufang'];
/** The first number says which set it is: 0 for somebody's own rules, the last one for own rules with a large board. */
const MOST_SETS = 32;
const LARGE = MOST_SETS - 1;
/** Ends that are not in the actions. Only ever add at the end; there is room for seven. */
const DECLARED: Ending[] = ['resign', 'time', 'agreed', 'open', 'slow'];
const NAME = 16;

/**
 * Passes choices through. Writing, it takes them down; reading, it ignores its argument and
 * says what was chosen. One walk over a game does both, so writer and reader cannot fall out
 * of step.
 */
interface Tape {
  /** a number below `range`, any as likely as the other */
  num(value: number, range: number): number;
  /** an index into `shares`, which say how likely each is */
  pick(index: number, shares: number[]): number;
}
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

function code(walk: (t: Tape) => void, first = 0): bigint {
  const taken: [from: bigint, share: bigint, total: bigint][] = [];
  walk({
    num: (value, range) => (taken.push([BigInt(value), 1n, BigInt(range)]), value),
    pick: (i, shares) => (taken.push([BigInt(sum(shares.slice(0, i))), BigInt(shares[i]), BigInt(sum(shares))]), i),
  });
  // The last choice goes in first, so that the first is on top for the reader.
  return taken.reduceRight((n, [from, share, total]) => (n / share) * total + from + (n % share), BigInt(first));
}

function decode<T>(n: bigint, walk: (t: Tape) => T): { value: T; rest: number } {
  const value = walk({
    num(_, range) {
      const v = Number(n % BigInt(range));
      n /= BigInt(range);
      return v;
    },
    pick(_, shares) {
      const total = BigInt(sum(shares));
      let at = Number(n % total);
      let i = 0;
      while (at >= shares[i]) at -= shares[i++];
      n = (n / total) * BigInt(shares[i]) + BigInt(at);
      return i;
    },
  });
  return { value, rest: Number(n) };
}

export function digits(n: bigint): string {
  let out = '';
  for (; n > 0n; n /= 62n) out = DIGITS[Number(n % 62n)] + out;
  return out;
}
export const undigits = (s: string) => [...s].reduce((n, c) => n * 62n + BigInt(DIGITS.indexOf(c)), 0n);

/** A saved position: 26 bytes, most of them 0 or 255, and the points. */
function position(t: Tape, { cols, rows }: RuleSpec, b?: number[]): number[] {
  const HEADER = 26;
  return Array.from({ length: HEADER + cols * rows }, (_, i) => {
    const v = b?.[i] ?? 0;
    if (i >= HEADER) return t.num(v, 4);
    return [0, 255][t.pick([0, 255].indexOf(v) & 3, [2, 1, 0, 1])] ?? t.num(v, 255);
  });
}

function ruleSet(t: Tape, { ruleId, rule: r }: Rules): Rules {
  const which = t.num(SETS.indexOf(ruleId ?? '') + 1 || (isSmall(r) ? 0 : LARGE), MOST_SETS);
  const id = SETS[which - 1];
  if (id) return { ruleId: id, rule: presetById(id)!.engine };
  if (which && which !== LARGE) throw new NotationError({ zh: '这条链接是新版丢方做的，这一版还打不开。更新了再试', en: 'This link was made by a newer version of the app. Update this one and try again' });
  const from = (least: number, most: number, v: number) => least + t.num(v - least, most - least + 1);
  const { cols, rows, hand } = which === LARGE ? RULE_RANGES : SMALL_RANGES;
  const rule = bare(from(cols[0], cols[1], r.cols), from(rows[0], rows[1], r.rows));
  rule.hand = [from(hand[0], hand[1], r.hand[0]), from(hand[0], hand[1], r.hand[1])];
  rule.diag = rule.diag.map((_, i) => from(0, GAIN, r.diag[i]));
  for (const [k, most, least = 0] of FIELDS) rule[k] = from(least, most, r[k]);
  return { ruleId: null, rule };
}

function seat(t: Tape, s: Seat): Seat {
  const REMOTE = 7;
  const kind = t.num(s.kind === 'human' ? 0 : s.kind === 'ai' ? s.level : REMOTE, REMOTE + 1);
  if (kind === 0) return { kind: 'human' };
  if (kind < REMOTE) return { kind: 'ai', level: kind as Level };
  const letters = s.kind === 'remote' ? [...cleanName(s.name)] : [];
  const length = t.num(letters.length, NAME + 1);
  const name = Array.from({ length }, (_, i) => String.fromCodePoint(t.num(letters[i]?.codePointAt(0) ?? 0, 0x110000))).join('');
  return { kind: 'remote', name: cleanName(name) };
}

/** People who can complete a shape mostly do, and they like to answer close by. */
function shareOf(e: Engine, a: number, last: number, cols: number) {
  if (kindOf(a) === TAKE) return 1;
  const near = last >= 0 && Math.max(Math.abs((toOf(a) % cols) - (last % cols)), Math.abs(Math.floor(toOf(a) / cols) - Math.floor(last / cols))) === 1;
  return (e.gain(a) ? 9 : 1) * (near ? 5 : 2);
}

function walk(t: Tape, e: Engine, g: Game): Game {
  const rules = ruleSet(t, g.setup);
  const seats: [Seat, Seat] = [seat(t, g.setup.seats[0]), seat(t, g.setup.seats[1])];
  const start = t.num(g.start ? 1 : 0, 2) ? position(t, rules.rule, g.start) : undefined;
  const declared = t.num(DECLARED.indexOf(g.result.how) + 1, 8);
  const winner = declared ? t.num(g.result.winner, 3) : 2;
  // A game that the rules ended is over when nothing more can be played.
  const length = declared ? t.num(g.actions.length, MAX_ACTIONS + 1) : MAX_ACTIONS;
  const actions: number[] = [];
  setOut(e, rules.rule, start);
  for (let last = -1; actions.length < length; ) {
    const legal = e.actions().sort((a, b) => a - b);
    if (!legal.length) break;
    const shares = legal.map((a) => shareOf(e, a, last, rules.rule.cols));
    const a = legal[t.pick(legal.indexOf(g.actions[actions.length]), shares)];
    e.apply(a);
    actions.push(a);
    last = toOf(a);
  }
  // A later version may know more ways to end a game.
  const how = DECLARED[declared - 1];
  const result = how ? { winner: winner as Side | 2, how } : declared ? null : ruling(e);
  if (!result) throw new Error('neither the rules nor a player ended this game');
  return { setup: { ...rules, seats, clock: null }, actions, result, start, date: 0 };
}

const damaged = () =>
  new NotationError({ zh: '这条链接不完整，棋谱没带过来。请对方再发一次', en: 'This link lost a part on the way, and the game with it. Ask for it again' });

/** Two characters that change if any other does, or if the rule set is no longer the one it was. */
const check = (body: string, r: RuleSpec) => digits(BigInt(fingerprint([...new TextEncoder().encode(body), ...encodeRule(r)])) % 62n ** BigInt(CHECK)).padStart(CHECK, '0');

const DAY = 86_400_000;
const EPOCH = Date.UTC(2000, 0, 1);

/** The game as a code of letters and digits, which no chat app takes for markup. The time of day is left out. */
export function pack(e: Engine, g: Game): string {
  const setup = shipped(g.setup) ? g.setup : { ...g.setup, ruleId: null };
  const { start } = layout(e, g);
  const played = replay(e, g).map((s) => s.action);
  // Two engines may go on for days if no rule stops them.
  const actions = played.slice(0, MAX_ACTIONS);
  // What cannot be played here to its end by the rules, or is too long for a link, is broken off.
  const result: Result = actions.length === played.length && (DECLARED.includes(g.result.how) || ruling(e)) ? g.result : { winner: 2, how: 'open' };
  const d = new Date(g.date);
  const day = g.date ? Math.max(0, (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / DAY) : 0;
  const body = LETTER + digits(code((t) => walk(t, e, { ...g, setup: { ...setup, seats: apart(setup.seats) }, start: start ? [...start] : undefined, actions, result }), day));
  return body + check(body, setup.rule);
}

/** Throws a `NotationError` if the code is not whole. */
export function unpack(e: Engine, packed: string): Game {
  if (!/^P[0-9A-Za-z]{3,8000}$/.test(packed)) throw damaged();
  const body = packed.slice(0, -CHECK);
  const n = undigits(body.slice(1));
  // The rules come first, so that a broken code is found out before anything is played.
  if (check(body, decode(n, (t) => ruleSet(t, NOTHING.setup)).value.rule) !== packed.slice(-CHECK)) throw damaged();
  try {
    const { value: g, rest } = decode(n, (t) => walk(t, e, NOTHING));
    return { ...g, setup: { ...g.setup, seats: together(g.setup.seats) }, date: rest ? new Date(2000, 0, 1 + rest, 12).getTime() : 0 };
  } catch {
    throw damaged();
  }
}

/** The code in a link that somebody pasted, or in the middle of a message. */
export const findCode = (text: string): string | null => /#\/(?:review|position)\/(P[0-9A-Za-z]+)/.exec(text)?.[1] ?? /^\s*(P[0-9A-Za-z]{8,})\s*$/.exec(text)?.[1] ?? null;

/** The Kid against the Farmer, for a book that has no games in it yet. */
export const SAMPLE = 'PRWAvMXCWdADSAutKT4uGL8SiRvgjxUQC5';

/** What the walk is given when it reads and has nothing to go by. */
const NOTHING: Game = {
  setup: { ruleId: null, rule: bare(LEAST, LEAST), seats: [{ kind: 'human' }, { kind: 'human' }], clock: null },
  actions: [],
  result: { winner: 2, how: 'open' },
  date: 0,
};
