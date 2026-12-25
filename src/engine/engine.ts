import { encodeRule, type RuleSpec } from './rules';

export const PLACE = 0;
export const MOVE = 1 << 14;
export const TAKE = 2 << 14;
export const KIND = 3 << 14;
/** No action is a larger number. */
export const LAST_ACTION = 0x3ffff;
// A point takes seven bits. Only boards of more than 128 points need an eighth, and it stands above all others.
export const kindOf = (a: number) => a & KIND;
export const toOf = (a: number) => (a & 127) | ((a >> 9) & 128);
export const fromOf = (a: number) => ((a >> 7) & 127) | ((a >> 10) & 128);
/** The bits that say where an action ends. */
export const at = (p: number) => (p & 127) | ((p & 128) << 9);
export const mkMove = (from: number, to: number) => MOVE | ((from & 127) << 7) | ((from & 128) << 10) | at(to);

export type Side = 0 | 1;
export const enum Phase {
  Place,
  Press,
  Move,
  Over,
}
export const DRAW = 2;
export const END_FEW = 1;
export const END_STUCK = 2;
export const END_QUIET = 3;

export interface View {
  side: Side;
  phase: Phase;
  pending: number;
  /** the stone to be taken is one's own, to let the enemy out */
  yielding: boolean;
  /** this is another exchange, held because the side that takes first in it cannot move */
  again: boolean;
  hand: [number, number];
  owed: [number, number];
  /** 0 first player, 1 second player, 2 draw, 3 undecided */
  winner: number;
  end: number;
  placed: number;
  quiet: number;
  stones: [number, number];
  /** 0 empty, 1 first player, 2 second player, 3 dead marker */
  cells: Uint8Array;
}

const SHAPES = ['square', 'line', 'diag', 'tigerBig', 'tigerSmall'] as const;
export type ShapeKind = (typeof SHAPES)[number];

/** One completed shape. `cells` ascend, so a line runs from end to end and a square is read row by row. */
export interface Shape {
  kind: ShapeKind;
  cells: number[];
  /** captures it is good for; 0 where squares made while placing earn nothing */
  gain: number;
  /** complete, but the repetition rule denies it its capture */
  barred: boolean;
}

export interface Effect {
  /** every point of every shape in `shapes` */
  formed: number[];
  shapes: Shape[];
  /** points lifted because they were surrounded */
  surrounded: number[];
  /** captures earned, which can be more than there are stones to take */
  gain: number;
  /** shapes were completed, but the repetition rule left nothing to take */
  barred: boolean;
}

const REFUSALS = [
  null,
  'over',
  'empty',
  'own',
  'enemy',
  'formed',
  'formedAlways',
  'dead',
  'occupied',
  'centre',
  'corner',
  'blocked',
] as const;
/**
 * Why nothing can be done with a point right now.
 *
 * - `over`: the game has ended
 * - `empty`: no stone here to take or to move
 * - `own`: an enemy stone is asked for, and this is the player's own
 * - `enemy`: one of the player's own stones is asked for, and this is the enemy's
 * - `formed`: safe, because it stands in a completed shape while loose stones remain
 * - `formedAlways`: safe, because this rule set never breaks a completed shape
 * - `dead`: captured already; it lies on its point until placing ends
 * - `occupied`: a stone stands here, and an open point is asked for
 * - `centre`: the first stone belongs on the centre
 * - `corner`: nothing may be placed on the corners
 * - `blocked`: the stone has nowhere to go
 */
export type Refusal = NonNullable<(typeof REFUSALS)[number]>;

const FLAWS = [null, 'bare', 'many', 'few', 'stuck'] as const;
/**
 * Why no game can go on from what somebody has laid out, and which side that is about.
 *
 * - `bare`: there is no stone on the board
 * - `many`: more stones than the rule set gives a side
 * - `few`: too few stones left, so the side has lost already
 * - `stuck`: the side is to move and cannot, and has lost by that
 */
export interface Flaw {
  why: NonNullable<(typeof FLAWS)[number]>;
  side: Side;
}

export interface Scored {
  action: number;
  score: number;
  depth: number;
}

export interface Exports {
  memory: WebAssembly.Memory;
  buffer(): number;
  set_rule(): void;
  reset(): void;
  actions(): number;
  apply(a: number): number;
  gain(a: number): number;
  view(): number;
  load(len: number): number;
  lay(): number;
  formed(side: number): void;
  lead(): number;
  reason(p: number): number;
  net_space(len: number): number;
  net_ready(): number;
  search_init(bits: number): void;
  search_clear(): void;
  think(depth: number, nodes: number, ms: number): number;
  begin(ms: number): void;
  value(a: number, depth: number, alpha: number, beta: number): number;
  nodes(): number;
  line(first: number, max: number): number;
}

export type Report = (depth: number, score: number, nodes: number, best: number) => void;

/** How the engine writes a set of points: a bit for each. */
const SET = 32;
function points(b: Uint8Array, at = 0): number[] {
  const out: number[] = [];
  for (let i = 0; i < SET * 8; i++) if (b[at + (i >> 3)] & (1 << (i & 7))) out.push(i);
  return out;
}

/** Pages of 64 KB, just above a power of two. */
const START = 513;
/**
 * When the engine has grown its own memory past a power of two, Chromium 91 to 94 go on with the old
 * bounds and read the wrong places; on Android 12 the search never ends. Growing it from out here does
 * no harm. So browsers of that age, which are the ones without `structuredClone`, start just above 512
 * pages: what the engine adds itself (about 260 for the largest search) stays well below 1024. What is
 * skipped is never written to and takes up no real memory.
 */
function open(instance: WebAssembly.Instance): Exports {
  const x = instance.exports as unknown as Exports;
  if (typeof structuredClone === 'undefined') x.memory.grow(Math.max(0, START - x.memory.buffer.byteLength / 65536));
  return x;
}

/** One instance of the WASM module, holding one rule set and one position. */
export class Engine {
  private x!: Exports;
  onReport: Report | null = null;
  private imports = {
    env: {
      now: () => performance.now(),
      report: (d: number, s: number, n: number, b: number) => this.onReport?.(d, s, n, b),
    },
  };

  /** Ready at once, but not for the main thread of a page: Chrome before 115 allows this only in workers. */
  constructor(module: WebAssembly.Module | null) {
    if (module) this.x = open(new WebAssembly.Instance(module, this.imports));
  }
  /** For pages. */
  static async open(module: WebAssembly.Module): Promise<Engine> {
    const e = new Engine(null);
    e.x = open(await WebAssembly.instantiate(module, e.imports));
    return e;
  }

  private get io() {
    return new Uint8Array(this.x.memory.buffer, this.x.buffer(), 1 << 16);
  }
  private get dv() {
    return new DataView(this.x.memory.buffer, this.x.buffer(), 1 << 16);
  }

  setRule(r: RuleSpec) {
    this.io.set(encodeRule(r));
    this.x.set_rule();
  }
  reset() {
    this.x.reset();
  }
  actions(): number[] {
    return this.list(this.x.actions());
  }
  /** Actions that the engine has written down. */
  private list(n: number): number[] {
    const d = this.dv;
    return Array.from({ length: n }, (_, i) => d.getUint32(i * 4, true));
  }
  apply(a: number): Effect | null {
    if (!this.x.apply(a)) return null;
    const b = this.io;
    const rest = 2 * SET;
    return {
      formed: points(b),
      shapes: Array.from({ length: b[rest + 2] }, (_, i) => {
        const at = rest + 3 + i * (SET + 3);
        return { kind: SHAPES[b[at]], cells: points(b, at + 3), gain: b[at + 1], barred: b[at + 2] !== 0 };
      }),
      surrounded: points(b, SET),
      gain: b[rest],
      barred: b[rest + 1] !== 0,
    };
  }
  gain(a: number) {
    return this.x.gain(a);
  }
  /** The stones of one side that stand in completed shapes. */
  formed(side: Side) {
    this.x.formed(side);
    return points(this.io);
  }
  /** Who would win if the quiet moves ran out now: more than 0 the first player, less than 0 the second, 0 nobody. */
  lead() {
    return this.x.lead();
  }
  /** Why no action can start on this point, or null if one can. */
  reason(point: number): Refusal | null {
    return REFUSALS[this.x.reason(point)];
  }
  save(): Uint8Array {
    const n = this.x.view();
    return this.io.slice(0, n);
  }
  /**
   * Restores what `save` gave. Throws a RangeError, and keeps the position it had, if the
   * bytes are not a position of the current rule set.
   */
  load(bytes: Uint8Array) {
    this.io.set(bytes);
    if (!this.x.load(bytes.length)) throw new RangeError('not a saved position of this rule set');
  }
  view(): View {
    return decodeView(this.save());
  }
  /**
   * Begins from stones that somebody has laid out: 0 empty, 1 and 2 stones of the first and the second
   * player, 3 and 4 dead ones of theirs. `hand` are those still to be placed, `side` goes on. Says what
   * is wrong if no game can go on from there, and keeps the position it had.
   */
  lay(cells: ArrayLike<number>, hand: readonly [number, number], side: Side): Flaw | null {
    this.io.set([side, ...hand]);
    this.io.set(cells, 3);
    const answer = this.x.lay();
    return answer ? { why: FLAWS[answer & 255]!, side: (answer >> 8) as Side } : null;
  }

  setNet(bytes: Uint8Array | null): boolean {
    const len = bytes?.length ?? 0;
    const at = this.x.net_space(len);
    if (bytes) new Uint8Array(this.x.memory.buffer, at, len).set(bytes);
    return this.x.net_ready() === 1;
  }
  searchInit(bits: number) {
    this.x.search_init(bits);
  }
  searchClear() {
    this.x.search_clear();
  }
  private moves(n: number): Scored[] {
    const d = this.dv;
    return Array.from({ length: n }, (_, i) => ({
      action: d.getUint32(i * 8, true),
      score: d.getInt16(i * 8 + 4, true),
      depth: d.getInt16(i * 8 + 6, true),
    }));
  }
  think(depth: number, nodes: number, ms: number) {
    return this.moves(this.x.think(depth, nodes, ms));
  }
  begin(ms: number) {
    this.x.begin(ms);
  }
  value(a: number, depth: number, alpha: number, beta: number) {
    return this.x.value(a, depth, alpha, beta);
  }
  nodes() {
    return this.x.nodes();
  }
  line(first: number, max: number) {
    return this.list(this.x.line(first, max));
  }
}

/** Where the points start in a saved position. */
const CELLS = 26;

export function decodeView(b: Uint8Array): View {
  return {
    side: b[0] as Side,
    phase: b[1] as Phase,
    pending: b[2],
    yielding: b[3] === 1,
    again: b[3] === 2,
    hand: [b[4], b[5]],
    owed: [b[6], b[7]],
    winner: b[8],
    end: b[9],
    placed: b[10],
    quiet: b[11] | (b[12] << 8),
    stones: [b[13], b[14]],
    cells: b.slice(CELLS),
  };
}

export const MATE = 30000;
/** Win probability for the side the score belongs to. */
export const winChance = (score: number) =>
  score > MATE - 1000 ? 1 : score < 1000 - MATE ? 0 : 1 / (1 + Math.exp(-score / 256));

/** Builds a serialized position from scratch, for lessons and puzzles. */
export function makePosition(
  cells: ArrayLike<number>,
  o: { side?: Side; phase?: Phase; hand?: [number, number]; placed?: number; pending?: number } = {},
): Uint8Array {
  const b = new Uint8Array(CELLS + cells.length);
  b[0] = o.side ?? 0;
  b[1] = o.phase ?? Phase.Move;
  b[2] = o.pending ?? 0;
  [b[4], b[5]] = o.hand ?? [0, 0];
  b[8] = 3;
  b[10] = o.placed ?? 0;
  b.fill(255, 15, CELLS - 1);
  for (let i = 0; i < cells.length; i++) {
    b[CELLS + i] = cells[i];
    if (cells[i] === 1) b[13]++;
    if (cells[i] === 2) b[14]++;
  }
  return b;
}
