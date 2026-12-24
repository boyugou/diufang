import { MATE, type Scored } from './engine';

/** Is this move, looked at this deep, worth at least `gamma` to the side to move? */
export interface Question {
  action: number;
  /** its index among the root moves */
  move: number;
  depth: number;
  gamma: number;
  /** who was asked */
  worker: number;
}

const INF = 32000;
export const DECIDED = MATE - 1000;
const DEEPEST = 60;
/** A value near zero is known well enough once it is pinned down this closely. */
const GRAIN = 12;
/** First step away from the expected value. */
const STEP = 24;
/** Workers that may close in on the leading move at the same time. */
const PROBES = 3;

/** The more lopsided the position, the less a few points matter. */
const grain = (value: number) => GRAIN + (Math.abs(value) >> 5);

/** Bounds on the value of every root move at one depth: it lies in [lo, hi). */
interface Row {
  lo: number[];
  hi: number[];
}

/**
 * Shares one search among workers that have no memory in common.
 *
 * Every job is a yes-or-no question about one root move. That is cheaper than asking for an exact
 * value, and any number of questions can be out at the same time. A few workers close in on the
 * value of the leading move from both sides while the others show, one move each, that nothing else
 * is better. Whoever finds nothing left to do starts on the next depth.
 */
export class Split {
  /** the depth being worked on; the one before it is complete */
  depth: number;
  /** value of the best move at the last complete depth */
  score: number;
  /** set when looking deeper cannot change anything */
  settled = false;
  /** root moves, most promising first */
  private order: number[];
  private rows = new Map<number, Row>();
  private open: Question[] = [];
  /** the workers that were asked about a move last, whose tables still remember it */
  private knows: number[][];
  /** who gave the last answer about a move */
  private expert: number[];

  /** Starts from what worker `first` found out alone. */
  constructor(
    private moves: Scored[],
    first: number,
    private onDepth: () => void,
  ) {
    this.order = moves.map((_, i) => i);
    this.knows = moves.map(() => []);
    this.expert = moves.map(() => first);
    this.depth = Math.max(2, moves[0].depth);
    this.score = moves[0].score;
  }

  private row(depth: number): Row {
    let r = this.rows.get(depth);
    if (!r) {
      r = { lo: this.moves.map(() => -INF), hi: this.moves.map(() => INF) };
      this.rows.set(depth, r);
    }
    return r;
  }

  /** The move to beat at this depth, and the best value anybody has proved so far. */
  private lead(depth: number) {
    const { lo } = this.row(depth);
    let best = this.order[0];
    for (const i of this.order) if (lo[i] > lo[best]) best = i;
    return { best, floor: lo[best] };
  }

  private done(depth: number, move: number) {
    const { floor } = this.lead(depth);
    return floor > -INF && this.row(depth).hi[move] <= floor + grain(floor);
  }

  /** What the leader is expected to be worth, before anything is known at this depth. */
  private guess(depth: number) {
    const before = depth > this.depth ? this.lead(depth - 1).floor : -INF;
    return before > -INF ? before : this.score;
  }

  /** Where to ask next about the leader, whose value lies in [lo, hi). */
  private probe(depth: number, move: number): number | null {
    const lo = this.row(depth).lo[move];
    const hi = this.row(depth).hi[move];
    const asked = this.open.filter((q) => q.depth === depth && q.move === move).map((q) => q.gamma);
    if (asked.length >= PROBES || hi - lo <= grain(lo)) return null;
    const g = this.guess(depth);
    let ladder: number[];
    if (lo > -INF && hi < INF) {
      ladder = [2, 1, 3].map((k) => Math.round(lo + ((hi - lo) * k) / 4));
    } else if (lo === -INF && hi === INF) {
      ladder = [g, g - STEP, g + STEP];
    } else {
      // The further it has strayed from the guess, the longer the strides.
      const from = lo > -INF ? lo : hi;
      const stride = Math.max(STEP, Math.abs(from - g)) * (lo > -INF ? 1 : -1);
      ladder = [from + stride, from + 2 * stride, from + 4 * stride];
    }
    const near = grain(g) / 2;
    return ladder.map((x) => Math.max(1 - INF, Math.min(INF - 1, x))).find((x) => x > lo && x < hi && asked.every((y) => Math.abs(y - x) >= near)) ?? null;
  }

  private pick(depth: number, worker: number): Question | null {
    const { lo, hi } = this.row(depth);
    const { best, floor } = this.lead(depth);
    const ready = (i: number) => depth === this.depth || this.done(this.depth, i);
    if (ready(best)) {
      const gamma = this.probe(depth, best);
      if (gamma !== null) return { action: this.moves[best].action, move: best, depth, gamma, worker };
    }
    // Show that the rest are no better, asking as little of them as what is known allows.
    const reach = floor > -INF ? floor : Math.min(this.guess(depth), hi[best]);
    const bar = reach + grain(reach);
    let choice = -1;
    let rank = Infinity;
    this.order.forEach((i, k) => {
      if (i === best || hi[i] <= bar || !ready(i)) return;
      if (this.open.some((q) => q.move === i && q.depth === depth)) return;
      const r = this.knows[i].includes(worker) ? k - 1000 : this.knows[i].length ? k + 1000 : k;
      if (r < rank) [rank, choice] = [r, i];
    });
    return choice < 0 ? null : { action: this.moves[choice].action, move: choice, depth, gamma: Math.max(bar, lo[choice] + 1), worker };
  }

  /** The most useful question for an idle worker, or null if there is none right now. */
  next(worker: number): Question | null {
    if (this.settled) return null;
    const q = this.pick(this.depth, worker) ?? (this.depth < DEEPEST ? this.pick(this.depth + 1, worker) : null);
    if (!q) return null;
    this.open.push(q);
    this.knows[q.move] = [worker, ...this.knows[q.move].filter((w) => w !== worker)].slice(0, PROBES);
    return q;
  }

  /** Records what a worker found. Afterwards some open questions may be `moot`. */
  answer(q: Question, value: number) {
    this.forget(q);
    this.expert[q.move] = q.worker;
    if (q.depth < this.depth) return;
    const r = this.row(q.depth);
    if (value >= q.gamma) r.lo[q.move] = Math.max(r.lo[q.move], value);
    else r.hi[q.move] = Math.min(r.hi[q.move], value + 1);
    // Workers with different tables can contradict each other; then the lower bound stands.
    if (r.hi[q.move] <= r.lo[q.move]) r.hi[q.move] = r.lo[q.move] + 1;
    this.advance();
  }

  forget(q: Question) {
    this.open = this.open.filter((x) => x !== q);
  }

  /** Nobody needs the answer any more, or a better question can be asked by now. */
  moot(q: Question) {
    if (this.settled || q.depth < this.depth || this.done(q.depth, q.move)) return true;
    const { lo, hi } = this.row(q.depth);
    const { floor } = this.lead(q.depth);
    return q.gamma <= lo[q.move] || q.gamma >= hi[q.move] || q.gamma < floor - grain(floor);
  }

  private advance() {
    while (!this.settled && this.order.every((i) => this.done(this.depth, i))) {
      const { best, floor } = this.lead(this.depth);
      const { hi } = this.row(this.depth);
      this.order = [best, ...this.order.filter((i) => i !== best)];
      this.score = floor;
      for (const i of this.order) this.moves[i] = { action: this.moves[i].action, score: i === best ? floor : hi[i] - 1, depth: this.depth };
      this.settled = Math.abs(floor) > DECIDED || this.depth >= DEEPEST;
      this.rows.delete(this.depth - 1);
      if (!this.settled) this.depth++;
      this.onDepth();
    }
  }

  /** The leader has just turned out worse than expected and nothing better is known yet. */
  get uneasy() {
    return this.lead(this.depth).floor === -INF && this.row(this.depth).hi[this.order[0]] < this.score - 2 * STEP;
  }

  /** Every move, the one to play now first. Scores of the others are upper bounds. */
  verdict(): Scored[] {
    const { lo, hi } = this.row(this.depth);
    const { best, floor } = this.lead(this.depth);
    const first = this.order[0];
    // At an unfinished depth another move takes over once it has proved better than the old leader is, or was a depth ago.
    const overtaken = best !== first && floor > -INF && (floor >= hi[first] - 1 || floor > this.score + grain(floor));
    const top = overtaken ? best : first;
    const pinned = lo[top] > -INF && hi[top] - lo[top] <= 2 * grain(lo[top]);
    const lead = overtaken || pinned ? { action: this.moves[top].action, score: lo[top], depth: this.depth } : this.moves[top];
    const rest = this.order.filter((i) => i !== top).map((i) => ({ ...this.moves[i], score: Math.min(this.moves[i].score, lead.score) }));
    return [lead, ...rest.sort((x, y) => y.score - x.score)];
  }

  /** The worker to ask how the game would go on after this move. */
  expertOn(action: number) {
    return this.expert[this.moves.findIndex((m) => m.action === action)];
  }
}
