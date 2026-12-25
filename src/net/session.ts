import { signal } from '@preact/signals';
import { type Engine, kindOf, Phase, type Side, TAKE } from '../engine/engine';
import { encodeRule } from '../engine/rules';
import { fingerprint } from './fingerprint';
import type { Link } from './link';
import { hasBoard, merge, PROTOCOL, readState, shared, type Ask, type Log, type Message, type Over, type Place, type Player, type State, type Terms } from './protocol';
import type { Trouble } from './trouble';

type Line = Pick<Link<Message>, 'hosting' | 'onOpen' | 'onMessage' | 'send'>;
type Heard<T extends Message['t']> = Extract<Message, { t: T }>;

const other = (s: Side) => (1 - s) as Side;
/** ms between two phrases from the other side; faster ones are dropped */
const BREATH = 700;

/**
 * A match against one player on another device, game after game. It keeps this side's record,
 * checks what the other side does against the rules, lets it decide only what is for it to
 * decide, and catches up after interruptions. It shows nothing and runs no clock: it reports
 * what happened, and is told what happened here.
 */
export class Session {
  /** The current game. Put it away as JSON, and `restore` picks it up after a reload. */
  readonly state = signal<State | null>(null);
  readonly opponent = signal<Player | null>(null);
  /** a request waiting for its answer, numbered by the side that made it */
  readonly asked = signal<{ ask: Ask; mine: boolean; id: number } | null>(null);
  readonly trouble = signal<Trouble | null>(null);

  /** The two have met and there is a game: a new one, or one to be picked up where `state` says. `before` is the one that it takes the place of. */
  onBegin: (before: State | null) => void = () => {};
  /** The other side played. */
  onAct: (action: number) => void = () => {};
  /** The last actions were taken back, and this many remain. The game goes on even if it had ended. */
  onCut: (remain: number) => void = () => {};
  /** The other side gave up or ran out of time, or a draw was agreed. */
  onEnd: (over: Over) => void = () => {};
  /** The other side turned the request down. */
  onNo = () => {};
  /** The other side played before it had heard the request, which counts for nothing now. */
  onLapse = () => {};
  onSay: (phrase: number) => void = () => {};

  private met = false;
  /**
   * This side knows all that it has played and asked for. A page that has come back may have forgotten
   * the last of it, so it takes what it is told until the other side has gone on.
   */
  private sure = false;
  /** What this side has asked for, and where. The answer may still come after it has played on, or asked again. */
  private wishes: { id: number; at: Place; ask: Ask }[] = [];
  private requests = 0;
  private spoke = -Infinity;

  constructor(
    private link: Line,
    private engine: Engine,
    private me: Player,
  ) {
    link.onOpen = () => this.greet();
    link.onMessage = (m) => this.hear(m);
  }

  /** Sets up a new match. The host does this, best before inviting, and the guest learns the terms on arrival. */
  start(terms: Terms) {
    const match = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
    if (!this.restore({ side: terms.side, log: newGame(match, 1, terms), hash: 0 })) throw new RangeError('These terms cannot be sent');
    this.sure = true;
    if (!this.opponent.value) return;
    this.tell();
    this.meet();
  }

  /** Picks up a match that was put away, before the two connect again. False if it is unusable. */
  restore(kept: unknown): boolean {
    const state = readState(kept);
    const hash = state && this.replay(state.log);
    if (!state || hash === null) return false;
    this.state.value = { ...state, hash };
    this.asked.value = null;
    this.heardOn(false);
    return true;
  }

  /** The player has opened another invitation. Whatever game its sender has on the board is the one that counts. */
  meetAgain() {
    this.met = this.sure = false;
  }

  /**
   * Records an action of this side, with what is left on its clock, and tells the other side.
   * During an interruption it is delivered later. False if it is not allowed.
   */
  play(action: number, left = 0): boolean {
    const s = this.state.value;
    if (!s || s.log.over || this.trouble.value || this.engine.view().side !== s.side || !this.engine.apply(action)) return false;
    const ms = Math.max(0, Math.round(left));
    this.append(action, s.side, ms);
    this.link.send({ t: 'act', at: place(s.log), a: action, hash: this.state.value!.hash, left: ms });
    return true;
  }

  resign() {
    this.end('resign');
  }

  /** This side's time has run out, for the game or for this turn. Only its own device can tell for sure. */
  timeUp(which: 'time' | 'slow') {
    this.end(which);
  }

  /**
   * Asks the other side for something. It is asked again after an interruption, and lapses
   * when the game moves on. An open request of theirs is answered by it: agreed to if it is
   * the same, else declined.
   */
  ask(ask: Ask) {
    const s = this.state.value;
    if (!s || !this.isSensible(ask, s.side)) return;
    if (ask.what === 'again' && this.trouble.value === 'theyMustUpdate') {
      // They have no game that this could follow, so there is nothing to agree to.
      this.trouble.value = null;
      return this.start(ask.terms);
    }
    const theirs = this.asked.value;
    if (theirs && !theirs.mine) {
      const same = agree(theirs.ask, ask);
      if (!this.answer(same) || same) return;
    }
    this.request(ask);
  }

  /** Answers the other side's request. False if the line is down, and then the request stays open. */
  answer(yes: boolean): boolean {
    const s = this.state.value;
    const theirs = this.asked.value;
    if (!s || !theirs || theirs.mine) return false;
    if (!yes) {
      if (!this.link.send({ t: 'no', id: theirs.id })) return false;
      this.asked.value = null;
      return true;
    }
    const { ask } = theirs;
    const log = grant(s.log, ask, other(s.side));
    const next = { side: ask.what === 'again' ? other(ask.terms.side) : s.side, log, hash: this.replay(log)! };
    if (!this.link.send({ t: 'state', ...next })) {
      this.replay(s.log);
      return false;
    }
    this.change(next);
    return true;
  }

  /** Says one of `PHRASES`. False if the line is down. */
  say(phrase: number): boolean {
    return this.link.send({ t: 'say', i: phrase });
  }

  private greet() {
    this.link.send({ t: 'hello', v: PROTOCOL, ...this.me, state: this.state.value });
    // Whatever was asked may not have got through.
    if (this.asked.value?.mine) this.request(this.asked.value.ask);
  }

  private request(ask: Ask) {
    const id = ++this.requests;
    this.asked.value = { ask, mine: true, id };
    const { log } = this.state.value!;
    this.wishes.push({ id, at: place(log), ask });
    this.link.send({ t: 'ask', at: place(log), ended: log.over !== null, id, ask });
  }

  private tell() {
    this.link.send({ t: 'state', ...this.state.value! });
  }

  private end(how: 'resign' | 'time' | 'slow') {
    const s = this.state.value;
    if (!s || this.isOver) return;
    this.asked.value = null;
    this.state.value = { ...s, log: { ...s.log, over: { how, by: s.side } } };
    this.tell();
  }

  // ---- the other side ----

  private hear(m: Message) {
    switch (m.t) {
      case 'hello':
        this.trouble.value = null;
        this.opponent.value = { name: m.name, lang: m.lang, app: m.app };
        // If they still want what they asked for, they say so again.
        if (this.asked.value?.mine === false) this.asked.value = null;
        if (m.state) this.reconcile(m.state);
        // They cannot read a game on a board that they do not have, nor say so.
        if (this.state.value && !hasBoard(m, this.state.value.log.rule)) this.trouble.value = 'theyMustUpdate';
        if (!this.met && this.state.value) this.meet();
        return;
      case 'state':
        return this.reconcile(m);
      case 'act':
        return this.hearAct(m);
      case 'ask':
        return this.hearAsk(m);
      case 'no':
        // By then they had forgotten what was asked before.
        this.wishes = this.wishes.filter((w) => w.id > m.id);
        if (!this.asked.value?.mine || this.asked.value.id !== m.id) return;
        this.asked.value = null;
        return this.onNo();
      case 'say': {
        const now = performance.now();
        if (now - this.spoke < BREATH) return;
        this.spoke = now;
        return this.onSay(m.i);
      }
      case 'stuck':
        this.trouble.value = 'mismatch';
        return;
      case 'stranger':
        this.trouble.value = m.v > PROTOCOL ? 'weMustUpdate' : m.v < PROTOCOL ? 'theyMustUpdate' : 'mismatch';
    }
  }

  private hearAct({ at, a, hash, left }: Heard<'act'>) {
    const s = this.state.value;
    if (!s) return;
    const { log, side } = s;
    const [game, cuts, n] = at;
    // Known here already, or played before news of a new game, a takeback or the end had arrived there.
    if (game < log.game || (game === log.game && (cuts < log.cuts || (cuts === log.cuts && (log.over || log.actions[n] === a))))) return;
    if (this.isHere(at) && this.engine.view().side !== side && this.engine.apply(a) && fingerprint(this.engine.save()) === hash) {
      const asked = this.asked.value?.mine;
      this.append(a, other(side), left);
      this.heardOn(true);
      this.onAct(a);
      if (asked) this.onLapse();
      return;
    }
    // Something is missing or the boards differ. The other side answers this with its own log.
    this.replay(log);
    this.tell();
  }

  private hearAsk({ at, ended, id, ask }: Heard<'ask'>) {
    const s = this.state.value;
    // If the game has moved on, the request has lapsed over there as well, or is about to.
    if (!s || !this.isHere(at) || ended !== (s.log.over !== null) || !this.isSensible(ask, other(s.side))) return;
    const mine = this.asked.value?.mine ? this.asked.value.ask : null;
    const same = mine !== null && agree(mine, ask);
    // Both asked in the same instant. If it is not for the same thing, the first player's request stands.
    if (mine && !same && s.side === 0) return;
    this.asked.value = { ask, mine: false, id };
    if (same) this.answer(true);
  }

  /** Brings the two records together, and sends the result back if the other side does not have it yet. */
  private reconcile(theirs: State) {
    const mine = this.state.value;
    const { hosting } = this.link;
    // Two different matches can only meet if one was left over. The host's is the one that was meant.
    const both = !mine ? theirs.log : mine.log.match === theirs.log.match ? merge(mine.log, theirs.log) : hosting ? mine.log : theirs.log;
    const log = mine && this.sure ? this.fair(mine, both, theirs.side) : both;
    const hash = log && this.replay(log);
    if (!log || hash === null || (`${place(log)}` === `${place(theirs.log)}` && hash !== theirs.hash)) {
      if (mine) this.replay(mine.log);
      this.trouble.value = 'mismatch';
      this.link.send({ t: 'stuck' });
      return;
    }
    this.trouble.value = null;
    const { met } = this;
    // Each side knows its colour in its own game. Should both claim the same one after a reload, the host is right.
    const known = mine && isSameGame(mine.log, log) && (this.sure || hosting || !isSameGame(theirs.log, log));
    this.change({ side: known ? mine.side : other(theirs.side), log, hash });
    if (!mine || hasMoved(mine.log, log)) this.heardOn(met);
    if (!equal(log, theirs.log)) this.tell();
  }

  /** The other side has gone on. It can no longer agree to anything that was asked for before. */
  private heardOn(sure: boolean) {
    this.wishes = [];
    this.sure = sure;
  }

  /**
   * What `next` comes to if it is for the other side to go there from this side's record: it plays its own
   * stones, ends the game for itself, and agrees to what was asked for here. Null for everything else.
   */
  private fair({ side, log }: State, next: Log, theirs: Side): Log | null {
    if (isSameGame(log, next) && log.cuts === next.cuts) return this.fairEnd(side, log, next);
    for (const { at, ask } of this.wishes) {
      if (ask.what === 'draw' || at[0] !== log.game || at[1] !== log.cuts) continue;
      const from = grant(log, ask, side);
      const mine = ask.what === 'again' ? ask.terms.side : side;
      const same = isSameGame(from, next) && from.cuts === next.cuts && termsOf(from) === termsOf(next) && theirs !== mine;
      const out = same && this.fairEnd(mine, from, next);
      if (out) return out;
    }
    return null;
  }

  /** The same within one game, and without takebacks. */
  private fairEnd(side: Side, log: Log, next: Log): Log | null {
    const n = shared(log, next);
    const was = this.turns(log);
    const is = this.turns(next);
    // Of what is new, nothing is for this side to do. What is missing has crossed the end of the game on its way.
    if (!was || !is || is.slice(n, -1).includes(side) || was.slice(n, -1).includes(other(side))) return null;
    const { over } = next;
    if (over && (over.how !== log.over?.how || (over.how !== 'draw' && over.by !== log.over.by))) {
      if (over.how === 'draw') {
        if (!this.wishes.some(({ at, ask }) => ask.what === 'draw' && `${at}` === `${place(next)}`)) return null;
      } else if (over.by === side || this.engine.view().phase === Phase.Over) return null;
      // Time runs out only for the side that has to play.
      else if (over.how !== 'resign' && is[next.actions.length] !== over.by) return null;
    }
    // This side knows best what its clock says, and clocks only run down.
    const left: [number, number] = [...next.left];
    left[side] = Math.max(left[side], log.left[side]);
    return { ...next, left };
  }

  /** Whose turn it was at each action of a log, and whose it is now. Null if the rules forbid it. */
  private turns(log: Log): Side[] | null {
    this.engine.setRule(log.rule);
    this.engine.reset();
    const all = [this.engine.view().side];
    return log.actions.every((a) => this.engine.apply(a) && all.push(this.engine.view().side)) ? all : null;
  }

  // ---- this side's record ----

  /** Plays a whole log on the engine and returns the fingerprint of where it leads, or null if the rules forbid it. */
  private replay(log: Log): number | null {
    this.engine.setRule(log.rule);
    this.engine.reset();
    return log.actions.every((a) => this.engine.apply(a)) ? fingerprint(this.engine.save()) : null;
  }

  /** Writes down an action that the engine has just played. */
  private append(action: number, by: Side, left: number) {
    const { side, log } = this.state.value!;
    const clocks: [number, number] = [...log.left];
    clocks[by] = left;
    this.asked.value = null;
    this.state.value = { side, log: { ...log, actions: [...log.actions, action], left: clocks }, hash: fingerprint(this.engine.save()) };
  }

  /** Takes on a new state and reports how it differs from the last. */
  private change(next: State) {
    const last = this.state.value;
    const { side, log } = next;
    this.state.value = next;
    if (!last || hasMoved(last.log, log)) this.asked.value = null;
    if (!last || last.side !== side || !isSameGame(last.log, log)) return this.meet(last && !isSameGame(last.log, log) ? last : null);
    if (!this.met) return;
    const { actions } = last.log;
    let { over } = last.log;
    const common = shared(last.log, log);
    if (common < actions.length || (over && !log.over)) {
      this.onCut(common);
      over = null;
    }
    for (const a of log.actions.slice(common)) this.onAct(a);
    // It makes no difference who offered a draw.
    if (log.over && (log.over.how !== over?.how || (log.over.how !== 'draw' && log.over.by !== over.by))) this.onEnd(log.over);
  }

  private meet(before: State | null = null) {
    this.met = true;
    this.onBegin(before);
  }

  private isSensible(ask: Ask, by: Side) {
    return ask.what === 'undo' ? ask.to === this.lastTurn(by) : ask.what === 'again' || !this.isOver;
  }
  /** Where the last turn of one side began, or -1. A stone that a move has earned belongs to the same turn. */
  private lastTurn(who: Side): number {
    const { log } = this.state.value!;
    let [at, last] = [-1, -1];
    this.engine.setRule(log.rule);
    this.engine.reset();
    log.actions.forEach((a, i) => {
      const { side, phase } = this.engine.view();
      const now = 4 * side + phase;
      if (side === who && (kindOf(a) !== TAKE || now !== last)) at = i;
      last = now;
      this.engine.apply(a);
    });
    return at;
  }

  /** How many actions remain if this side takes back its last turn, or -1 if it has not had one. */
  get undoTo() {
    return this.state.value ? this.lastTurn(this.state.value.side) : -1;
  }

  /** The rules or one of the players have ended the game. */
  get isOver() {
    return this.state.value!.log.over !== null || this.engine.view().phase === Phase.Over;
  }

  /** The other side waits for this one to play. */
  get isMyTurn() {
    return !this.isOver && this.engine.view().side === this.state.value!.side;
  }

  private isHere(at: Place) {
    return `${at}` === `${place(this.state.value!.log)}`;
  }
}

const place = (log: Log): Place => [log.game, log.cuts, log.actions.length];

const isSameGame = (a: Log, b: Log) => a.match === b.match && a.game === b.game;

/** Whether a request made at `a` has lapsed at `b`. How the game has ended makes no difference to that. */
const hasMoved = (a: Log, b: Log) => a.match !== b.match || `${place(a)}` !== `${place(b)}` || !a.over !== !b.over;

const equal = (a: Log, b: Log) =>
  a.match === b.match && `${place(a)}` === `${place(b)}` && a.over?.how === b.over?.how && a.over?.by === b.over?.by;

const newGame = (match: string, game: number, { rule, clock }: Terms): Log => ({
  match,
  game,
  cuts: 0,
  rule,
  clock,
  left: [clock?.game ?? 0, clock?.game ?? 0],
  actions: [],
  over: null,
});

/** What a game becomes if a request by `by` is granted. */
function grant(log: Log, ask: Ask, by: Side): Log {
  switch (ask.what) {
    case 'undo':
      return { ...log, cuts: log.cuts + 1, actions: log.actions.slice(0, ask.to), over: null };
    case 'draw':
      return { ...log, over: { how: 'draw', by } };
    case 'again':
      return newGame(log.match, log.game + 1, ask.terms);
  }
}

/** Rules and clock in one line, to compare them. */
const termsOf = ({ rule, clock }: Pick<Terms, 'rule' | 'clock'>) => [encodeRule(rule), clock?.game, clock?.turn, clock?.byStones].join();

/** Whether two requests, one from each side, come to the same thing. */
function agree(a: Ask, b: Ask): boolean {
  if (a.what === 'again' && b.what === 'again') return a.terms.side !== b.terms.side && termsOf(a.terms) === termsOf(b.terms);
  return a.what === 'draw' && b.what === 'draw';
}
