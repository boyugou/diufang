import { signal } from '@preact/signals';
import { audio } from '../audio';
import type { Ai, Level, Thought } from '../engine/ai';
import { END_FEW, END_STUCK, fromOf, kindOf, MOVE, Phase, TAKE, toOf, winChance, type Side, type View } from '../engine/engine';
import type { Mark } from '../scene/marks';
import { countUp, isScrap, newId, records, remember, saved, shelve, type ClockSpec, type Result, type Saved, type Setup } from './store';
import type { Step, Table } from './table';
import type { Why } from './why';

const other = (s: Side) => (1 - s) as Side;
/** The engine agrees to a draw if the player's chances are at least this good. */
const FAIR = 0.45;
/** If the clock has not ticked for so many ms, the device was asleep. */
const ASLEEP = 5000;

/** Whether the i-th action began a turn, rather than being a capture the turn had earned. */
export function beginsTurn(steps: Step[], i: number) {
  const s = steps[i];
  const before = steps[i - 1];
  return kindOf(s.action) !== TAKE || !before || before.side !== s.side || before.phase !== s.phase;
}
/** Whether the turn an action belongs to is not over yet, because it has earned another stone. */
const goesOn = ({ side, phase, view }: Step) => view.side === side && view.phase === phase && view.pending > 0;

/** What the engine recommends, and what can be said for it. */
export interface Tip {
  /** the turn it was asked for after */
  after: Step | null;
  action: number;
  why: Why | null;
}

/** The other device, if someone there has one of the seats. */
export interface Far {
  /** of this game, the same on both devices */
  readonly id: string;
  /** Something was played here, with this much left on the clock. False if it came too late to count. */
  act(action: number, left: number): boolean;
  /** Whoever sits here gave up, or ran out of time for the game or for this turn. */
  end(how: 'resign' | 'time' | 'slow'): void;
}

/** What is left of a game that is over. */
export interface Ended {
  result: Result;
  /** takes the result out of the count again, in case the last turn is taken back */
  uncount: () => void;
}

/** One game between two seats: people, engine levels, or someone on another device. */
export class Match {
  /** whose engine is thinking */
  readonly thinking = signal<Side | null>(null);
  /** a hint has been asked for and is not here yet */
  readonly wondering = signal(false);
  readonly result = signal<Result | null>(null);
  /** chance that the first player wins, or null while unknown */
  readonly balance = signal<number | null>(null);
  /** ms left for the game, and for this turn */
  readonly left = signal<[number, number]>([0, 0]);
  readonly turnLeft = signal(0);
  readonly paused = signal(false);
  private readonly tip = signal<Tip | null>(null);

  /** what it is called wherever it is put away: in the book, and in other windows */
  readonly id: string;
  /** seconds to let each move sink in when nobody is playing, only watching */
  pace = 0;

  private run = 0;
  private abort: AbortController | null = null;
  private asking: AbortController | null = null;
  /** when the last stone lies still */
  settled: Promise<void> = Promise.resolve();
  private timer = 0;
  private beat = 0;
  private hints = 0;
  private undos = 0;
  private closed = false;
  /** the last move is made, though its stone may still be on its way */
  private done = false;
  private uncount = () => {};

  constructor(
    readonly table: Table,
    readonly setup: Setup,
    private ai: Ai,
    private from: Saved | null = null,
    /** the game that plays itself behind the title: nothing is counted or kept */
    readonly idle = false,
    readonly far: Far | null = null,
    /** for a game that is only laid out again */
    private over: Ended | null = null,
  ) {
    this.id = from?.id ?? far?.id ?? newId();
    if (over) this.uncount = over.uncount;
  }

  /** The seat of the person looking at this screen; the first one if both sit here. */
  get me(): Side {
    return this.setup.seats[0].kind === 'human' || this.setup.seats[1].kind !== 'human' ? 0 : 1;
  }
  get alone() {
    return this.setup.seats.filter((s) => s.kind === 'human').length === 1;
  }
  get watching() {
    return this.setup.seats.every((s) => s.kind === 'ai');
  }

  begin() {
    const { rule, clock } = this.setup;
    this.table.hands.value = 'none';
    this.table.onChoose = (a) => {
      if (!this.far || this.far.act(a, this.left.value[this.me])) this.play(a);
    };
    // The stones of the last game go back from where they lie. Without one they are in their heaps from the start.
    const seconds = this.from || this.table.rule ? 0.6 : 0;
    this.table.open(rule, { start: this.from?.start, actions: this.from?.actions, seconds, lost: true });
    this.left.value = this.from?.left ?? [clock?.game ?? 0, clock?.game ?? 0];
    this.hints = this.from?.hints ?? 0;
    this.undos = this.from?.undos ?? 0;
    void this.ai.setRule(rule);
    if (!this.over) return this.next(this.from?.turn ?? clock?.turn);
    this.done = true;
    const { result } = this.over;
    this.result.value = result;
    this.balance.value = result.winner === 2 ? 0.5 : 1 - result.winner;
    this.table.refresh();
  }

  /** Plays an action for whoever is to move, wherever it came from. */
  play(action: number) {
    this.settled = this.table.act(action);
    const s = this.table.last.value!;
    // The placing is over, or the way is blocked and there is another exchange: something else begins.
    const turns = s.phase === Phase.Place ? s.view.phase !== Phase.Place : s.view.again && s.view.owed.every(Boolean);
    if (turns && !this.idle) audio.play('phase', { delay: 0.5 });
    this.next();
  }

  /** `left`: the time for this turn, if it was begun before. */
  private next(left?: number) {
    const run = ++this.run;
    this.quit();
    const v = this.table.view.value;
    const seat = this.setup.seats[v.side];
    const { last } = this.table;
    if (left !== undefined || !last.value || !goesOn(last.value)) this.turnLeft.value = left ?? this.setup.clock?.turn ?? 0;
    if (v.phase === Phase.Over) {
      this.finish({ winner: v.winner as Side | 2, how: v.end === END_FEW ? 'few' : v.end === END_STUCK ? 'stuck' : 'quiet' });
      return;
    }
    this.save();
    this.tick();
    this.table.hands.value = seat.kind === 'human' ? v.side : 'none';
    this.table.refresh();
    if (seat.kind === 'ai') void this.think(run, seat.level);
    else if (!this.far) this.weigh(run);
  }

  /** `wait`: ms until it is asked again if nothing comes of it. */
  private async think(run: number, level: Level, wait = 500) {
    const side = this.table.view.value.side;
    this.thinking.value = side;
    this.abort = new AbortController();
    try {
      const [t] = await Promise.all([this.ai.choose(this.table.position, level, { signal: this.abort.signal }), this.settled]);
      if (this.pace) await new Promise((r) => setTimeout(r, this.pace * 1000));
      while (this.paused.value && run === this.run) await new Promise((r) => setTimeout(r, 120));
      if (run !== this.run) return;
      this.thinking.value = null;
      this.play(t.moves[0].action);
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      // An engine thread may break down when memory is short. There is a new one for the next question, sooner or later.
      setTimeout(() => run === this.run && void this.think(run, level, Math.min(2 * wait, 8000)), wait);
      console.warn(e);
    }
  }

  /** Forms an opinion while a person is thinking. */
  private weigh(run: number) {
    this.abort = new AbortController();
    const side = this.table.view.value.side;
    this.ai
      .analyse(this.table.position, { ms: 350, signal: this.abort.signal })
      .then((t) => {
        if (run === this.run && t.moves.length) this.balance.value = chance(t, side);
      })
      .catch(() => {});
  }

  private quit() {
    this.abort?.abort();
    this.asking?.abort();
    this.abort = this.asking = null;
    this.thinking.value = null;
    this.wondering.value = false;
  }

  // ---- what a player can ask for ----

  /** How many actions would remain after taking back the last turn, or -1. */
  get undoTo() {
    const steps = this.table.steps.value;
    for (let i = steps.length - 1; i >= 0; i--) if (beginsTurn(steps, i) && this.setup.seats[steps[i].side].kind === 'human') return i;
    return -1;
  }
  get canUndo() {
    return this.undoTo >= 0 && !this.result.value && this.table.view.value.phase !== Phase.Over && !this.far;
  }
  /** Whether the last turn may be taken back though it ended the game. Nobody takes back what was won, given up or agreed on. */
  get canReturn() {
    const r = this.result.value;
    return !!r && ['few', 'stuck', 'quiet'].includes(r.how) && !this.far && this.undoTo >= 0 && !(this.alone && r.winner === this.me);
  }
  undo() {
    if (this.undoTo >= 0) this.rewind(this.undoTo);
  }
  /** Goes on from where the first `n` actions led. */
  rewind(n: number) {
    const { done } = this;
    this.undos++;
    this.tip.value = null;
    this.uncount();
    this.uncount = () => {};
    this.result.value = null;
    this.done = false;
    this.table.rewind(n);
    this.settled = Promise.resolve();
    // What goes on is no lost game in the book either.
    if (done && records.value.some((r) => r.id === this.id)) remember({ ...this.state, date: Date.now(), result: { winner: 2, how: 'open' } });
    this.next();
  }

  /** Whether the engine can be asked for something: only on a turn that is played here. */
  get canAsk() {
    const v = this.table.view.value;
    return !this.far && !this.wondering.value && this.setup.seats[v.side].kind === 'human' && v.phase !== Phase.Over && !this.result.value;
  }
  /** What the engine thinks of the game, or null if something else happened meanwhile. */
  private async consult(ms: number): Promise<Thought | null> {
    if (!this.canAsk) return null;
    const { side } = this.table.view.value;
    this.abort?.abort();
    this.asking = new AbortController();
    this.wondering.value = true;
    try {
      const t = await this.ai.analyse(this.table.position, { ms, signal: this.asking.signal });
      this.balance.value = chance(t, side);
      return t;
    } catch (e) {
      if ((e as Error).name !== 'AbortError') throw e;
      return null;
    } finally {
      this.wondering.value = false;
    }
  }
  async hint() {
    const t = await this.consult(1400);
    if (!t) return;
    this.hints++;
    const { action } = t.moves[0];
    this.tip.value = { after: this.table.last.value, action, why: this.table.why(action) };
    this.table.extra.value = suggestion(action);
    this.table.refresh();
  }
  /** The hint, as long as nothing has been played on it. */
  get advice(): Tip | null {
    const tip = this.tip.value;
    return tip && tip.after === this.table.last.value ? tip : null;
  }
  /** Offers the engine a draw. It agrees as soon as the stones are placed, unless it has the better of it. */
  async offer(): Promise<'yes' | 'no' | 'early' | null> {
    if (this.canAsk && this.table.view.value.phase === Phase.Place) return 'early';
    const t = await this.consult(700);
    if (!t) return null;
    // Where there is only one way to go on, the engine does not weigh the game.
    if (t.moves.length < 2 || winChance(t.moves[0].score) < FAIR) return 'no';
    this.agree();
    return 'yes';
  }

  resign(side: Side = this.alone ? this.me : this.table.view.value.side) {
    if (side === this.me) this.far?.end('resign');
    this.finish({ winner: other(side), how: 'resign' });
  }
  agree() {
    this.finish({ winner: 2, how: 'agreed' });
  }
  /** The other side has left for good. */
  breakOff() {
    this.finish({ winner: 2, how: 'open' });
  }

  // ---- time ----

  private tick() {
    clearInterval(this.timer);
    if (!this.setup.clock) return;
    this.beat = performance.now();
    this.timer = window.setInterval(() => {
      const now = performance.now();
      const dt = now - this.beat;
      this.beat = now;
      if (this.table.moving.value || this.paused.value) return;
      // On one device the clock stands still while nobody sees the board. Between two, time goes on
      // behind other pages, but not while this one sleeps: then the line is down.
      if (dt > ASLEEP || (!this.far && document.hidden)) return;
      const side = this.table.view.value.side;
      const left: [number, number] = [...this.left.value];
      left[side] = Math.max(0, left[side] - dt);
      this.left.value = left;
      const turn = this.setup.clock!.turn;
      if (turn) this.turnLeft.value = Math.max(0, this.turnLeft.value - dt);
      const least = turn ? Math.min(left[side], this.turnLeft.value) : left[side];
      if (Math.floor(least / 5000) !== Math.floor((least + dt) / 5000)) this.save();
      if (least < 10_000 && Math.floor(least / 1000) !== Math.floor((least + dt) / 1000)) audio.play('tick');
      // When the other side's time is up, its own device says so.
      if (least <= 0 && (!this.far || side === this.me)) this.flag(side, left[side] ? 'slow' : 'time');
    }, 100);
  }
  /** The time of `side` is up. */
  flag(side: Side, how: 'time' | 'slow') {
    if (side === this.me) this.far?.end(how);
    this.finish(late(side, how, this.setup.clock!, this.table.view.value));
  }

  // ---- the end ----

  private finish(r: Result) {
    // Whoever gives up while the last stone is still falling comes too late.
    if (this.done) return;
    this.done = true;
    const run = ++this.run;
    this.quit();
    clearInterval(this.timer);
    this.table.hands.value = 'none';
    this.table.cancel();
    this.table.refresh();
    void this.settled.then(() => {
      // Until that stone lay still, the turn may have been taken back, or the game closed.
      if (run !== this.run) return;
      this.result.value = r;
      if (this.idle) return;
      this.balance.value = r.winner === 2 ? 0.5 : 1 - r.winner;
      const cells = Array.from(this.table.board.cells);
      if (r.winner !== 2) this.table.stage.hop(cells.flatMap((c, p) => (c === r.winner + 1 ? [p] : [])));
      audio.play(r.winner === 2 ? 'draw' : !this.alone || r.winner === this.me ? 'win' : 'lose');
    });
    if (this.idle) return;
    if (!this.far && this.ours) saved.value = null;
    const { state } = this;
    if (isScrap(state)) return;
    remember({ ...state, date: Date.now(), result: r });
    const foe = this.setup.seats[other(this.me)];
    // Who wins from a position that was laid out by hand depends on the position. Such games are not counted.
    if (this.alone && foe.kind === 'ai' && !state.start) this.uncount = countUp(this.setup.ruleId ?? 'own', foe.level, r.winner === 2 ? 2 : r.winner === this.me ? 0 : 1);
  }

  get ended(): Ended | null {
    const result = this.result.value;
    return result && { result, uncount: this.uncount };
  }
  /** What another game begins from, if this one began from a position that was laid out by hand. */
  get again(): Saved | null {
    const { setup, from } = this;
    return from?.start ? { setup, start: from.start, actions: [], left: [setup.clock?.game ?? 0, setup.clock?.game ?? 0], hints: 0, undos: 0 } : null;
  }
  get state(): Saved & { id: string } {
    return { setup: this.setup, actions: this.table.actions, left: this.left.value, hints: this.hints, undos: this.undos, id: this.id, start: this.from?.start };
  }
  /** Whether the game that waits to be played on is this one. An older version put it away without a name. */
  private get ours() {
    return !saved.value || saved.value === this.from || saved.value.id === this.id;
  }
  /** Keeps the game for later, as it stands at this moment. That of another window goes into the book. */
  private save() {
    if (this.idle || this.far || this.done) return;
    if (!this.ours) shelve();
    saved.value = { ...this.state, turn: this.turnLeft.value };
  }
  /** What another window has made of this game, if it was played on there. */
  get news(): { from: Saved; ended: Ended | null } | null {
    if (this.idle || this.far || this.done) return null;
    const g = saved.value;
    if (g) return g.id === this.id && `${g.actions}` !== `${this.table.actions}` ? { from: g, ended: null } : null;
    const r = records.value.find((x) => x.id === this.id && x.result.how !== 'open');
    return r ? { from: r, ended: { result: r.result, uncount: () => {} } } : null;
  }

  /** `keep`: puts it away as it stands. */
  close(keep = true) {
    if (keep && !this.closed) this.save();
    this.closed = true;
    this.run++;
    this.quit();
    clearInterval(this.timer);
    this.table.hands.value = 'none';
  }
}

/** What comes of it when the time of `side` is up, for the whole game or for one turn. Stones are counted only at the end of the game, or whoever is ahead could win by waiting. */
export function late(side: Side, how: 'time' | 'slow', { byStones }: ClockSpec, { stones, hand }: Pick<View, 'stones' | 'hand'>): Result {
  const [a, b] = [stones[0] + hand[0], stones[1] + hand[1]];
  return { winner: how === 'slow' || !byStones ? other(side) : a === b ? 2 : a > b ? 0 : 1, how };
}

/** Chance that the first player wins, from a thought of `side`. */
export const chance = (t: Thought, side: Side) => {
  const p = winChance(t.moves[0]?.score ?? 0);
  return side === 0 ? p : 1 - p;
};

/** Marks for a move the engine recommends. */
export const suggestion = (a: number): Mark[] => {
  const to: Mark = { kind: 'hint', p: toOf(a) };
  return kindOf(a) === MOVE ? [{ kind: 'ring', p: fromOf(a) }, to] : [to];
};
