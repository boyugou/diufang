import { computed, signal } from '@preact/signals';
import { audio } from '../audio';
import { at, type Engine, fromOf, KIND, kindOf, mkMove, MOVE, Phase, PLACE, TAKE, toOf, type Effect, type Refusal, type Side, type View } from '../engine/engine';
import type { RuleSpec } from '../engine/rules';
import type { Mark } from '../scene/marks';
import type { BoardState, Stage, StageEvent, StageInput } from '../scene/stage';
import { why, type Why } from './why';

/** One action, with everything the interface may want to know about it later. */
export interface Step {
  action: number;
  side: Side;
  /** the phase it was played in */
  phase: Phase;
  effect: Effect;
  view: View;
  board: BoardState;
}

/** Whose stones may be moved by hand. */
export type Hands = 'none' | 'both' | Side;

export type Note =
  | { t: 'refused'; why: Refusal; p: number }
  /** a press that landed on no point */
  | { t: 'missed' }
  | null;

const EMPTY_VIEW: View = {
  side: 0,
  phase: Phase.Place,
  pending: 0,
  yielding: false,
  again: false,
  hand: [0, 0],
  owed: [0, 0],
  winner: 3,
  end: 0,
  placed: 0,
  quiet: 0,
  stones: [0, 0],
  cells: new Uint8Array(),
};
const NOTHING: { view: View; board: BoardState } = { view: EMPTY_VIEW, board: { cells: [], hand: [0, 0], lost: [0, 0] } };

/** The pointer has come down on a point, and which stone was already in the hand by then. */
interface Press {
  p: number;
  from: number | null;
}

/**
 * How the stones lie in a position that nobody here has seen come about. Of the dead ones it does not say whose they
 * are, so they are shared out until the numbers come out right. What is neither here nor in hand is lost.
 */
export function strewn(rule: RuleSpec, { cells, hand, stones }: Pick<View, 'cells' | 'hand' | 'stones'>): BoardState {
  const [a, b] = [0, 1].map((s) => Math.max(0, rule.hand[s] - hand[s] - stones[s]));
  const dead = cells.filter((c) => c > 2).length;
  let first = Math.min(a, dead);
  return { hand: [...hand], lost: [a - first, Math.max(0, b - dead + first)], cells: Array.from(cells, (c) => (c < 3 ? c : first-- > 0 ? 3 : 4)) };
}

/**
 * The board as people handle it: it holds one position and its history, asks the engine
 * what is legal, turns presses and drags into actions, and has the stage act them out.
 * Matches, puzzles, lessons and reviews are all played on a table.
 */
export class Table implements StageInput {
  private start: Uint8Array | null = null;
  private first = NOTHING;
  /** what may be done now, in the order of the engine, and once more to look something up */
  private legal: number[] = [];
  private known = new Set<number>();
  /** a review shows an earlier position without forgetting what came after */
  private shown = signal(0);
  private all = signal<Step[]>([]);
  private lit = -1;
  /** where the stone in the hand would come down */
  private land: number | null = null;
  private by: 'mouse' | 'finger' | 'keys' = 'mouse';
  private pressed: Press | null = null;
  private quiet: Promise<void> = Promise.resolve();

  rule!: RuleSpec;
  readonly picked = signal<number | null>(null);
  readonly note = signal<Note>(null);
  readonly hands = signal<Hands>('none');
  /** a stone is on its way */
  readonly moving = signal(false);
  /** another page lies over the game */
  frozen = false;
  /** presses that came while the last stone was on its way, one after the other, and where each was let go */
  private early: { p: number; up: number | null; sure: boolean }[] = [];
  /** Where lines are close together a tap only aims: the stone hangs over this point until another tap means it. */
  readonly aimed = signal<number | null>(null);
  /** the marks that were shown from elsewhere when it was aimed */
  private told: Mark[] = [];
  readonly cursor = signal<number | null>(null);
  /** counts the presses that found nothing for anybody here to do on the board */
  readonly vain = signal(0);
  /** extra marks from a hint, a lesson or a review */
  readonly extra = signal<Mark[]>([]);

  readonly steps = computed(() => this.all.value.slice(0, this.shown.value));
  readonly length = computed(() => this.all.value.length);
  readonly at = computed(() => this.shown.value);
  readonly last = computed<Step | null>(() => this.all.value[this.shown.value - 1] ?? null);
  readonly view = signal<View>(EMPTY_VIEW);

  /** Someone chose an action by hand. A match plays it; a puzzle may refuse it. */
  onChoose: (action: number) => void = (a) => void this.act(a);
  /** Lets a lesson narrow down what may be done. */
  allow: ((action: number) => boolean) | null = null;
  /** Show rings around the stones that may be taken, and dents where a stone may go. */
  help = signal(true);
  /** Light up the point where the stone in the hand would land. */
  aim = signal(true);

  constructor(
    readonly stage: Stage,
    private engine: Engine,
  ) {
    stage.input = this;
  }

  // ---- position ----

  /**
   * Sets up a game: from the first stone, or from a stored position with its history.
   * `lost` are the stones each side had lost before that position, or true for all that are neither on the board nor
   * in hand. Without it they are not in the scene.
   * With `at`, only so many of the actions are shown for now, as `show` would.
   */
  open(rule: RuleSpec, o: { start?: ArrayLike<number> | null; actions?: number[]; at?: number; seconds?: number; lost?: [number, number] | true } = {}) {
    this.rule = rule;
    this.stage.whole();
    this.start = o.start ? Uint8Array.from(o.start) : null;
    let { actions = [] } = o;
    this.engine.setRule(rule);
    try {
      if (this.start) this.engine.load(this.start);
    } catch {
      // Another version has put this away, and here nobody can begin from there. The board stays empty.
      this.start = null;
      actions = [];
    }
    const view = this.engine.view();
    const seen = strewn(rule, view);
    this.first = { view, board: o.lost === true ? seen : { ...seen, lost: o.lost ?? [0, 0] } };
    this.all.value = [];
    this.shown.value = 0;
    this.clean();
    const steps: Step[] = [];
    let board = this.first.board;
    for (const a of actions) {
      const s = this.apply(a, board);
      if (!s) break;
      steps.push(s);
      board = s.board;
    }
    this.all.value = steps;
    this.shown.value = steps.length;
    if (o.at !== undefined && o.at < steps.length) this.goto(o.at);
    this.settle(o.seconds ?? 0);
  }

  /** Lays out stones that nobody can play with, given as in a `BoardState`. Without them nothing is left on the board, nor beside it. */
  clear(rule: RuleSpec, cells: number[] = [], seconds = 0) {
    this.rule = rule;
    this.start = null;
    this.engine.setRule(rule);
    this.first = { view: EMPTY_VIEW, board: { ...NOTHING.board, cells } };
    this.all.value = [];
    this.shown.value = 0;
    this.clean();
    this.settle(seconds, EMPTY_VIEW);
  }

  get actions() {
    return this.all.value.slice(0, this.shown.value).map((s) => s.action);
  }
  get position() {
    return { start: this.start, actions: this.actions };
  }
  get options() {
    return this.legal;
  }
  /** Who would win if the quiet moves ran out now, or null. */
  get ahead(): Side | null {
    const n = this.engine.lead();
    return n ? (n > 0 ? 0 : 1) : null;
  }
  /** Whether nothing loose is left to take, so that shapes no longer protect what stands in them. */
  get bare(): boolean {
    const formed = this.engine.formed((1 - this.view.value.side) as Side);
    return this.legal.every((a) => formed.includes(toOf(a)));
  }
  /** What speaks for an action. */
  why(action: number): Why | null {
    return why(this.engine, action);
  }
  viewAt(n: number) {
    return n ? this.all.value[n - 1].view : this.first.view;
  }
  get board() {
    return this.last.value?.board ?? this.first.board;
  }
  history() {
    return this.all.value;
  }

  private apply(action: number, before: BoardState): Step | null {
    const was = this.engine.view();
    const effect = this.engine.apply(action);
    if (!effect) return null;
    const view = this.engine.view();
    const foe = 1 - was.side;
    const cells = [...view.cells].map((c, p) => (c !== 3 ? c : before.cells[p] > 2 ? before.cells[p] : foe + 3));
    const lost: [number, number] = [...before.lost];
    for (const s of [0, 1]) {
      const count = (b: BoardState) => b.hand[s] + [...(b.cells as number[])].filter((c) => c === s + 1 || c === s + 3).length;
      lost[s] += count(before) - count({ cells, hand: view.hand, lost });
    }
    return { action, side: was.side, phase: was.phase, effect, view, board: { cells, hand: [...view.hand], lost } };
  }

  /** Plays an action and acts it out. Resolves when the next one may follow. */
  async act(action: number) {
    if (this.shown.value < this.all.value.length) this.cut(this.shown.value);
    const before = this.board;
    const step = this.apply(action, before);
    if (!step) throw new Error(`Not legal here: ${action}`);
    this.all.value = [...this.all.value, step];
    this.shown.value = this.all.value.length;
    const { early } = this;
    this.clean();
    this.early = early;
    this.view.value = step.view;
    this.ask();
    this.moving.value = true;
    const done = this.stage.play(eventsOf(step, before));
    // The thread stays around what was made until the last stone for it has been taken.
    if (step.view.pending === 0) this.stage.untie(kindOf(action) === TAKE ? 0.25 : 0.4);
    this.quiet = done;
    await done;
    if (this.quiet !== done) return;
    this.moving.value = false;
    this.take();
  }

  private ask() {
    this.legal = this.view.value === EMPTY_VIEW ? [] : this.engine.actions();
    this.known = new Set(this.legal);
  }
  private cut(n: number) {
    this.all.value = this.all.value.slice(0, n);
    this.goto(n);
  }
  private goto(n: number) {
    if (this.start) this.engine.load(this.start);
    else this.engine.reset();
    for (const s of this.all.value.slice(0, n)) this.engine.apply(s.action);
    this.shown.value = n;
  }
  private clean() {
    this.picked.value = null;
    this.note.value = null;
    this.extra.value = [];
    this.pressed = null;
    this.early = [];
    this.land = null;
    this.wait(null);
  }
  private settle(seconds: number, view = this.engine.view()) {
    this.quiet = Promise.resolve();
    this.moving.value = false;
    this.view.value = view;
    this.ask();
    this.stage.arrange(this.board, seconds);
    this.take();
  }

  /** Forgets everything after the first `n` actions. */
  rewind(n: number, seconds = 0.4) {
    this.clean();
    this.cut(n);
    this.settle(seconds);
  }
  /** Shows the position after `n` actions; the rest stays known. Resolves when the stones lie still. */
  show(n: number, seconds = 0.35): Promise<void> {
    n = Math.max(0, Math.min(this.all.value.length, n));
    const step = n === this.shown.value + 1 ? this.all.value[n - 1] : null;
    const before = this.board;
    this.clean();
    this.goto(n);
    if (!step) {
      this.settle(seconds);
      return this.stage.time.wait(seconds);
    }
    // One step ahead is played properly.
    this.view.value = step.view;
    this.ask();
    this.stage.untie();
    const done = this.stage.play(eventsOf(step, before));
    if (kindOf(step.action) === TAKE && step.view.pending === 0) this.stage.untie(0.25);
    this.quiet = done;
    this.refresh();
    return done;
  }

  // ---- hands on the board ----

  /** It is up to the person here, as soon as the last stone lies. */
  private get due() {
    const h = this.hands.value;
    const v = this.view.value;
    return !this.frozen && v.phase !== Phase.Over && (h === 'both' || h === v.side);
  }
  private get mine() {
    return this.due && !this.moving.value;
  }
  /** The point of the last action, if it was chosen here. Where the machine has just taken a stone, one may well want to place. */
  private get clicked() {
    const { action, side } = this.last.value!;
    return this.hands.value === 'both' || side === this.view.value.side ? toOf(action) : null;
  }
  private can(a: number) {
    return this.known.has(a) && (!this.allow || this.allow(a));
  }
  /** What choosing this point would mean on its own, or null. */
  private direct(p: number) {
    if (p < 0) return null;
    const v = this.view.value;
    const a = v.pending ? TAKE | at(p) : v.phase === Phase.Place ? PLACE | at(p) : null;
    return a !== null && this.can(a) ? a : null;
  }
  private movable(p: number) {
    return this.legal.some((a) => kindOf(a) === MOVE && fromOf(a) === p && this.can(a));
  }

  /** A finger between two points means the one where something can be done. */
  pull(p: number) {
    const from = this.picked.value;
    // Another tap most likely means the stone that hangs there, and yet has to be able to mean the point beside it.
    if (p === this.aimed.value) return 1.65;
    if (this.direct(p) !== null || (from !== null && this.can(mkMove(from, p)))) return 1;
    // A stone in the hand is meant to go somewhere, rather than back.
    if (from !== null && this.pressed) return p === from ? 1 : 0;
    if (p === from) return 0.6;
    return !this.view.value.pending && this.movable(p) ? 1 : 0;
  }

  /** The turn has come: whoever's hand is over the board already takes the next stone. */
  private take() {
    const { by } = this;
    if (!this.due) this.early = [];
    if (this.early.length && this.mine) {
      // What was pressed meanwhile happens as if stones fell in no time.
      while (this.early.length && this.mine) {
        const { p, up, sure } = this.early.shift()!;
        this.press(p, by === 'finger');
        if (up !== null) this.drop(up, sure);
        this.by = by;
      }
    } else if (!this.mine) this.refresh();
    else if (this.by !== 'keys') this.lift(this.lit);
    else {
      if (this.cursor.value !== null) this.point(this.cursor.value);
      this.refresh();
    }
  }

  hover(p: number) {
    this.lit = p;
    this.by = 'mouse';
    this.wait(null);
    if (this.mine) this.lift(p);
  }

  /** The stone in question goes with the pointer, over whatever lies in between. */
  private lift(p: number) {
    const v = this.view.value;
    const from = this.picked.value;
    this.land = null;
    if (v.pending) this.stage.putBack();
    else if (v.phase === Phase.Place) {
      if (this.direct(p) !== null) this.land = p;
      if (this.stage.near) this.stage.carry({ side: v.side }, { snap: this.land });
      else this.stage.putBack();
    } else if (from !== null) {
      if (p >= 0 && this.can(mkMove(from, p))) this.land = p;
      this.stage.carry({ point: from }, this.stage.near ? { snap: this.land } : 'rise');
    } else if (p >= 0 && this.movable(p)) this.stage.carry({ point: p }, 'rise');
    else this.stage.putBack();
    this.refresh();
  }

  press(p: number, touch = false) {
    this.lit = p;
    this.by = touch ? 'finger' : 'mouse';
    this.note.value = null;
    if (!this.mine) {
      // Quick players need not wait for the last stone to lie. A second click on the same point means nothing, unless the
      // first was only a tap.
      const last = this.early[this.early.length - 1];
      if (!this.due) this.vain.value++;
      else if (p !== (last?.p ?? this.clicked)) this.early.push({ p, up: null, sure: true });
      else if (last) last.sure = true;
      return;
    }
    this.pressed = { p, from: this.picked.value };
    if (this.view.value.pending === 0 && this.view.value.phase === Phase.Move && p >= 0 && this.movable(p)) this.picked.value = p;
    this.lift(p);
  }
  drag(p: number) {
    this.lit = p;
    if (this.mine) this.lift(p);
  }
  release(p: number, sure = true) {
    const late = this.early[this.early.length - 1];
    if (late?.up !== null) this.drop(p, sure);
    else {
      Object.assign(late, { up: p, sure });
      return !sure && this.direct(p) !== null;
    }
    return this.aimed.value !== null;
  }
  private drop(p: number, sure: boolean) {
    const down = this.pressed;
    this.pressed = null;
    if (!this.mine || !down) return;
    // Who has taken up another stone is through with the one that hangs there.
    const aimed = this.picked.value === down.from ? this.aimed.value : null;
    if (aimed !== null) {
      if (p < 0) return this.letGo();
      // Near what hangs there nothing else can be meant, unless it could hang there as well or goes back to where it came from.
      const { cols } = this.rule;
      const beside = Math.max(Math.abs((p % cols) - (aimed % cols)), Math.abs(Math.floor(p / cols) - Math.floor(aimed / cols))) < 2;
      if (beside && p !== down.from && this.wish(p) === null) p = aimed;
    }
    if (!sure && p !== aimed && this.mistakable(p)) return this.hang(p);
    this.wait(null);
    this.choose(p, down);
    if (this.by === 'finger') {
      this.lit = -1;
      this.land = null;
      if (this.picked.value !== null) this.stage.carry({ point: this.picked.value }, 'rise');
      if (this.mine) this.refresh();
    }
  }

  /** What letting go at this point would do, or null. */
  private wish(p: number) {
    const from = this.picked.value;
    return this.direct(p) ?? (p >= 0 && from !== null && this.can(mkMove(from, p)) ? mkMove(from, p) : null);
  }
  /** A tap here may well have meant a point beside it. Where only one can be chosen, or they lie apart as the steps of a stone do, it has not. */
  private mistakable(p: number) {
    if (this.direct(p) !== null) return this.legal.filter((a) => this.can(a)).length > 1;
    if (this.wish(p) === null) return false;
    const { cols } = this.rule;
    return [p % cols ? p - 1 : -1, (p + 1) % cols ? p + 1 : -1, p - cols, p + cols].some((q) => q !== this.picked.value && this.wish(q) !== null);
  }
  /** Has a stone wait over this point, or the one that is to be taken be ringed, until another tap means it. */
  private hang(p: number) {
    const v = this.view.value;
    const from = this.picked.value;
    this.lit = p;
    this.told = this.extra.value;
    this.wait(p);
    if (!v.pending) {
      this.land = p;
      this.stage.carry(from === null ? { side: v.side } : { point: from }, { above: p });
    }
    this.refresh();
  }
  private wait(p: number | null) {
    if (p === this.aimed.value) return;
    this.aimed.value = p;
    this.stage.aim(p);
  }
  /** A stone that hangs over a point goes back to where it came from. */
  letGo() {
    if (this.aimed.value === null) return;
    this.wait(null);
    this.picked.value = this.land = null;
    this.lit = -1;
    this.stage.putBack();
    this.refresh();
  }
  /** Another way to mean it: by pressing the words that say so. */
  mean() {
    const p = this.aimed.value;
    const a = p === null || !this.mine ? null : this.wish(p);
    if (a !== null) this.commit(a);
  }

  cancel(back = false) {
    this.early = this.early.filter((e) => e.up !== null);
    const from = back && this.pressed ? this.pressed.from : null;
    const aimed = back ? this.aimed.value : null;
    this.pressed = null;
    this.lit = -1;
    this.land = null;
    this.picked.value = from;
    if (aimed !== null && this.mine) return this.hang(aimed);
    this.wait(null);
    // Nobody holds a stone out of turn, or after the end.
    if (!this.mine) return this.stage.putBack();
    if (from === null) this.stage.putBack();
    else this.stage.carry({ point: from }, 'rise');
    this.refresh();
  }

  private choose(p: number, down: Press) {
    const direct = this.direct(p);
    if (direct !== null) return this.commit(direct);
    const from = this.picked.value;
    if (from === null) {
      if (this.by === 'finger') this.stage.putBack();
      if (p >= 0) this.refuse(p);
      else if (this.legal.length) this.note.value = { t: 'missed' };
      return;
    }
    if (p >= 0 && p !== from && this.can(mkMove(from, p))) return this.commit(mkMove(from, p));
    if (p === from && down.from !== p) return;
    // Pressing it again, or bare ground, puts a stone back, and so does letting go of a drag.
    // Pressing where it cannot go does not: it stays in the hand.
    const there = p >= 0 && p !== from;
    if (!there || down.p !== p) {
      this.picked.value = null;
      this.stage.putBack();
    }
    this.refresh();
    if (there) this.refuse(p, this.view.value.cells[p] === 0);
  }

  private commit(a: number) {
    this.picked.value = null;
    this.land = null;
    this.wait(null);
    this.stage.mark(this.trace());
    this.onChoose(a);
  }

  private refuse(p: number, tooFar = false) {
    const why = tooFar ? 'blocked' : this.engine.reason(p);
    this.stage.refuse(p);
    if (!why) return;
    this.note.value = { t: 'refused', why, p };
    if (why === 'formed' || why === 'formedAlways') this.stage.hop(this.engine.formed((1 - this.view.value.side) as Side));
  }

  /** Arrow keys move a cursor over the board; the action key does what a tap does. */
  key(k: 'up' | 'down' | 'left' | 'right' | 'act' | 'cancel') {
    const { cols, rows } = this.rule;
    if (k === 'cancel') {
      if (this.aimed.value !== null) this.letGo();
      else if (this.picked.value === null) return false;
      this.picked.value = null;
      this.stage.putBack();
      this.refresh();
      return true;
    }
    const from = this.cursor.value ?? Math.floor(rows / 2) * cols + Math.floor(cols / 2);
    if (k === 'act' && this.cursor.value !== null) {
      this.press(from);
      this.release(from);
      this.by = 'keys';
      this.refresh();
      return true;
    }
    this.by = 'keys';
    const c = (from % cols) + (k === 'left' ? -1 : k === 'right' ? 1 : 0);
    const r = Math.floor(from / cols) + (k === 'up' ? -1 : k === 'down' ? 1 : 0);
    if (this.cursor.value === null) this.cursor.value = from;
    else if (c >= 0 && r >= 0 && c < cols && r < rows) {
      this.cursor.value = r * cols + c;
      audio.play('hover');
    }
    if (this.mine) this.point(this.cursor.value);
    this.refresh();
    return true;
  }

  /** The keyboard's way of holding a stone above a point. */
  private point(p: number) {
    const v = this.view.value;
    const from = this.picked.value;
    if (v.pending) return;
    if (v.phase === Phase.Place) this.stage.carry({ side: v.side }, { above: p });
    else if (from !== null) this.stage.carry({ point: from }, { above: p });
    else if (this.movable(p)) this.stage.carry({ point: p }, 'rise');
    else this.stage.putBack();
  }

  // ---- marks ----

  /** What the last turn has done, for whoever has looked away: where it ended, where its stone came from, and what was taken. */
  private trace(): Mark[] {
    const steps = this.steps.value;
    const { cells } = this.board;
    const marks: Mark[] = [];
    const empty = (kind: 'left' | 'gone', p: number) => cells[p] || marks.push({ kind, p });
    let i = steps.length - 1;
    const taker = this.view.value.pending ? null : steps[i]?.side;
    for (; i >= 0 && kindOf(steps[i].action) === TAKE; i--) if (steps[i].side === taker) empty('gone', toOf(steps[i].action));
    if (i < 0) return marks;
    const { action, side, effect } = steps[i];
    if (kindOf(action) === MOVE) empty('left', fromOf(action));
    for (const p of effect.surrounded) empty('gone', p);
    if (cells[toOf(action)] === side + 1) marks.push({ kind: 'last', p: toOf(action) });
    return marks;
  }

  refresh() {
    // Nothing hangs over the board any more when it is somebody else's turn, or when a hint shows another way.
    if (this.aimed.value !== null && (!this.due || this.extra.value !== this.told)) return this.letGo();
    const marks: Mark[] = [];
    const v = this.view.value;
    const from = this.picked.value;
    if (from === null) marks.push(...this.trace());
    // A stone that is dead but still lies there is crossed out.
    v.cells.forEach((c, p) => c > 2 && marks.push({ kind: 'cross', p }));
    if (this.mine) {
      if (v.pending) {
        const help = this.help.value;
        // Among rings around all of them, the one that is recommended would not be seen.
        const told = this.extra.value.some((m) => m.kind === 'hint');
        for (const a of this.legal) {
          const lit = toOf(a) === this.lit;
          if (this.can(a) && (lit ? help || this.aimed.value !== null : help && !told)) marks.push({ kind: lit ? 'red' : 'choice', p: toOf(a) });
        }
      } else if (from !== null) {
        marks.push({ kind: 'ring', p: from });
        const here = this.stage.layout.point(from);
        if (this.help.value)
          for (const a of this.legal)
            if ((a & KIND) === MOVE && fromOf(a) === from && this.can(a))
              marks.push({ kind: 'dent', p: toOf(a), delay: this.stage.layout.point(toOf(a)).distanceTo(here) * 0.03 });
      }
    }
    if (this.mine && this.land !== null && (this.aim.value || this.aimed.value !== null)) marks.push({ kind: this.by === 'finger' ? 'aim' : 'land', p: this.land });
    if (this.cursor.value !== null) marks.push({ kind: 'cursor', p: this.cursor.value });
    this.stage.mark([...marks, ...this.extra.value]);
  }
}

/** What the stage has to act out for a step. */
export function eventsOf(s: Step, before: BoardState): StageEvent[] {
  const out: StageEvent[] = [];
  const to = toOf(s.action);
  const after = s.board.cells;
  const gone = (p: number): StageEvent => (after[p] > 2 ? { t: 'bury', at: p } : { t: 'take', at: [p] });
  if (kindOf(s.action) === TAKE) out.push(gone(to));
  else {
    out.push(kindOf(s.action) === MOVE ? { t: 'move', from: fromOf(s.action), to } : { t: 'place', side: s.side, to });
    for (const x of s.effect.shapes) if (!x.barred) out.push({ t: 'form', cells: x.cells, by: to, big: x.cells.length > 4 });
    const caught = s.effect.surrounded;
    if (caught.length) out.push(...(after[caught[0]] > 2 ? caught.map(gone) : [{ t: 'take' as const, at: caught }]));
  }
  // Dead stones are cleared away together when placing ends.
  const cleared = Array.from(before.cells, (c, p) => (c > 2 && after[p] === 0 ? p : -1)).filter((p) => p >= 0);
  if (kindOf(s.action) === TAKE && before.cells[to] < 3 && s.phase === Phase.Place && s.view.phase !== Phase.Place && after[to] === 0 && s.board.lost.some((n, i) => n - before.lost[i] > 1)) {
    // The stone taken last was buried and cleared in the same breath.
    return [{ t: 'bury', at: to }, { t: 'take', at: [...cleared, to] }];
  }
  if (cleared.length) out.push({ t: 'take', at: cleared });
  return out;
}
