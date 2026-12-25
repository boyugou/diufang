// What the apps of two players say to each other. `Session` does the talking.
//
// Each side runs the rules itself and keeps its own copy of the game, a `Log`. An action
// carries its place in the game and a fingerprint of the position it leads to. One that
// comes out of turn or against the rules is not played, and a fingerprint that differs
// shows at once that the two copies no longer agree. Then, and after every interruption,
// they exchange whole logs, bring them together (`merge`) and replay the result, which
// both sides can do alone and with the same outcome. Whole logs are also how a new game,
// a takeback or the end of a game is announced. If a log cannot be replayed, or says something
// that is not for the other side to decide, the game stops, and both say so.

import { LAST_ACTION, type Side } from '../engine/engine';
import { isSmall, readRule, type RuleSpec } from '../engine/rules';
import type { Lang, Text } from '../i18n';
import { list, matching, oneOf, orNull, record, tagged, whole, yes, type Read } from '../readers';

/**
 * Two apps play only if they agree on this. It goes up when a message changes its meaning
 * or `Engine.save` its layout, which the fingerprints cover.
 */
export const PROTOCOL = 1;

export interface Player {
  name: string;
  lang: Lang;
  /** version of the app, for display */
  app: string;
}

/** Whether the app of that version has boards of this size. A proposal it cannot read stays without an answer. */
export const hasBoard = ({ app }: Player, rule: RuleSpec) => isSmall(rule) || !app.startsWith('1.0.');

/** Times are in milliseconds. */
export interface Clock {
  /** for the whole game, on each side */
  game: number;
  /** for one turn, 0 for no limit */
  turn: number;
  /** when the time for the game runs out: true, whoever has more stones wins; false, that side loses */
  byStones: boolean;
}

export interface Terms {
  rule: RuleSpec;
  clock: Clock | null;
  /** the side that whoever proposes these terms wants to play; side 0 begins */
  side: Side;
}

/** How a player ended a game. If the rules ended it, the engine knows. */
export interface Over {
  /** `time`: the time for the game is up. `slow`: that for one turn. */
  how: 'resign' | 'time' | 'slow' | 'draw';
  /** the side that gave up, ran out of time, or offered the draw */
  by: Side;
}

export interface Log {
  /** made up at random by whoever starts a match, and shared by all its games */
  match: string;
  /** which game of the match, from 1 */
  game: number;
  /** how many times actions were taken back in this game */
  cuts: number;
  rule: RuleSpec;
  clock: Clock | null;
  /** what each side had on its clock after its last action */
  left: [number, number];
  actions: number[];
  over: Over | null;
}

/** A game as one side sees it. */
export interface State {
  side: Side;
  log: Log;
  /** fingerprint of the position the log leads to */
  hash: number;
}

/** What an invitation says, so that the guest knows before the two have met. */
export interface Note {
  name: string;
  terms: Terms;
}

export type Ask = { what: 'undo'; to: number } | { what: 'draw' } | { what: 'again'; terms: Terms };

/** A place in a match: game, cuts, number of actions. */
export type Place = [number, number, number];

export type Message =
  | ({ t: 'hello'; v: number; state: State | null } & Player)
  | ({ t: 'state' } & State)
  | { t: 'act'; at: Place; a: number; hash: number; left: number }
  | { t: 'ask'; at: Place; ended: boolean; id: number; ask: Ask }
  /** turns down the request with this number; agreeing to one sends the new state instead */
  | { t: 'no'; id: number }
  | { t: 'say'; i: number }
  /** the other side's log cannot be replayed here */
  | { t: 'stuck' }
  /** never sent: a greeting in another version of the protocol, or one that makes no sense here */
  | { t: 'stranger'; v: number };

/** Ready-made phrases, each shown in the reader's own language. They are sent by number, so only add at the end. */
export const PHRASES: Text[] = [
  { zh: '你好', en: 'Hello' },
  { zh: '该你咧', en: 'Your turn' },
  { zh: '容我想想', en: 'Let me think' },
  { zh: '不急，慢慢来', en: 'Take your time' },
  { zh: '等我一下', en: 'Back in a moment' },
  { zh: '美得很', en: 'Beautiful' },
  { zh: '哎呀，失手了', en: 'Oh no, my mistake' },
  { zh: '好险', en: 'That was close' },
  { zh: '服咧', en: 'You got me' },
  { zh: '下得高兴，多谢', en: 'That was fun, thank you' },
];

/**
 * Brings two copies of one match together: the newer game, the one with more takebacks, the
 * one that has ended, the longer one. Both sides come to the same result. Terms stay as
 * `mine` has them, because they cannot change within a game.
 */
export function merge(mine: Log, theirs: Log): Log {
  if (mine.game !== theirs.game) return mine.game > theirs.game ? mine : theirs;
  const further = furthest(mine, theirs);
  if (further) return { ...further, rule: mine.rule, clock: mine.clock };
  // Neither continues the other. Go back to where they last agreed, and give both the time they had.
  const left: [number, number] = [Math.max(mine.left[0], theirs.left[0]), Math.max(mine.left[1], theirs.left[1])];
  return { ...mine, cuts: mine.cuts + 1, actions: mine.actions.slice(0, shared(mine, theirs)), left };
}

function furthest(a: Log, b: Log): Log | null {
  if (a.cuts !== b.cuts) return a.cuts > b.cuts ? a : b;
  const [short, long] = a.actions.length > b.actions.length ? [b, a] : [a, b];
  // An end stands where it was declared. An action that crossed it on the way is void.
  if (a.over && b.over) return short !== long && short.actions.length < long.actions.length ? short : a.over.how + a.over.by < b.over.how + b.over.by ? a : b;
  if (a.over || b.over) return a.over ? a : b;
  return shared(short, long) === short.actions.length ? long : null;
}

/** How many actions two logs have in common before they part. */
export function shared(a: Log, b: Log): number {
  let n = 0;
  while (n < a.actions.length && a.actions[n] === b.actions[n]) n++;
  return n;
}

const MAX_NAME = 16;
/** A game between people takes a few hundred. */
export const MAX_ACTIONS = 5000;
const MAX_TEXT = 48 * 1024;
const DAY = 86_400_000;

/** One line, without control characters or marks that turn text around, no longer than fits. */
export const oneLine = (s: string, most: number) =>
  [...s.normalize('NFC').replace(/(?:(?!\u200d)[\p{C}\p{Z}])+/gu, ' ').replace(/(\p{M}{2})\p{M}+/gu, '$1').trim()].slice(0, most).join('');
export const cleanName = (s: string) => oneLine(s, MAX_NAME);

const side = whole<Side>(0, 1);
const time = whole(0, DAY);
const place = list<number, Place>(whole(0, 9999), 3);

/** With no time at all, a game would be lost before it began. */
const clock = orNull(record<Clock>({ game: whole(1000, DAY), turn: time, byStones: yes }));
const terms = record<Terms>({ rule: readRule, clock, side });
const log = record<Log>({
  match: matching(/^[0-9a-z]{12}$/),
  game: whole(1, 9999),
  cuts: whole(0, 9999),
  rule: readRule,
  clock,
  left: list<number, [number, number]>(time, 2),
  actions: list(whole(0, LAST_ACTION), 0, MAX_ACTIONS),
  over: orNull(record<Over>({ how: oneOf('resign', 'time', 'slow', 'draw'), by: side })),
});
const state = record<State>({
  side,
  hash: whole(0, 0xffffffff),
  log: (x) => {
    const l = log(x);
    // Time can only run out where there is a clock.
    return l && (l.clock || (l.over?.how !== 'time' && l.over?.how !== 'slow')) ? l : undefined;
  },
});
const player = {
  name: (x: unknown) => (typeof x === 'string' ? cleanName(x) : undefined),
  /** A later version may speak a language that this one has never heard of. */
  lang: (x: unknown): Lang | undefined => (typeof x === 'string' ? (x === 'zh' ? 'zh' : 'en') : undefined),
  app: matching(/^[\w.+-]{1,20}$/),
};
const ASKS: { [W in Ask['what']]: Read<Extract<Ask, { what: W }>> } = {
  undo: record<Extract<Ask, { what: 'undo' }>>({ what: oneOf('undo'), to: whole(0, MAX_ACTIONS) }),
  draw: record<Extract<Ask, { what: 'draw' }>>({ what: oneOf('draw') }),
  again: record<Extract<Ask, { what: 'again' }>>({ what: oneOf('again'), terms }),
};

type Wired<T extends Message['t']> = Extract<Message, { t: T }>;
const READ: { [T in Exclude<Message['t'], 'stranger'>]: Read<Wired<T>> } = {
  hello: record<Wired<'hello'>>({ t: oneOf('hello'), v: oneOf(PROTOCOL), ...player, state: orNull(state) }),
  state: (x) => {
    const s = state(x);
    return s && { t: 'state', ...s };
  },
  act: record<Wired<'act'>>({ t: oneOf('act'), at: place, a: whole(0, LAST_ACTION), hash: whole(0, 0xffffffff), left: time }),
  ask: record<Wired<'ask'>>({ t: oneOf('ask'), at: place, ended: yes, id: whole(1, 1e9), ask: tagged<Ask>('what', ASKS) }),
  no: record<Wired<'no'>>({ t: oneOf('no'), id: whole(1, 1e9) }),
  say: record<Wired<'say'>>({ t: oneOf('say'), i: whole(0, PHRASES.length - 1) }),
  stuck: record<Wired<'stuck'>>({ t: oneOf('stuck') }),
};

/** These read what was put away as JSON. */
export const readState = (x: unknown): State | null => state(x) ?? null;
export const readPlayer = record<Player>(player);

const readMessage = tagged<Message>('t', READ);

export const codec = {
  encode(m: Message): string {
    // The other side drops what it cannot accept, without a word. Better to fail here.
    if (!readMessage(m)) throw new Error(`Malformed message: ${m.t}`);
    return JSON.stringify(m);
  },
  decode(text: string): Message | null {
    if (text.length > MAX_TEXT) return null;
    let x: unknown;
    try {
      x = JSON.parse(text);
    } catch {
      return null;
    }
    const m = readMessage(x);
    if (m) return m;
    const { t, v } = (x ?? {}) as { t?: unknown; v?: unknown };
    return t === 'hello' && Number.isInteger(v) ? { t: 'stranger', v: v as number } : null;
  },
};
