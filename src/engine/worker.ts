import { Engine, type Scored } from './engine';
import type { Level } from './ai';
import { enter, Player } from './levels';
import type { RuleSpec } from './rules';

export interface Position {
  start: Uint8Array | null;
  actions: number[];
}

/** Work for one engine thread, done in the order it arrives. */
type Job =
  /** Takes up a position and deepens alone for a moment, for the best move or for `every` one. */
  | { t: 'root'; pos: Position; ms: number; every?: boolean }
  /** What a root move is worth to the side that plays it, searched with the window [alpha, beta]. */
  | { t: 'value'; action: number; depth: number; alpha: number; beta: number }
  /** The move a player of this level picks, all by himself. */
  | { t: 'play'; pos: Position; level: Exclude<Level, 6> };

/** What can be asked of an engine thread; every query gets one reply unless it is dropped. */
export type Query =
  | Job
  /** How this worker expects the game to go on after a root move. Answered between slices. */
  | { t: 'line'; action: number };

export type Request =
  | { t: 'init'; module: WebAssembly.Module; bits: number }
  | { t: 'rule'; rule: RuleSpec; net: Uint8Array | null }
  | { t: 'drop'; id: number }
  /** Stand still after the current slice, or go on. */
  | { t: 'hold'; on: boolean }
  | (Query & { id: number });

export interface Reply {
  id: number;
  nodes: number;
  value?: number;
  moves?: Scored[];
  line?: number[];
  error?: string;
}

/** How long to work, in ms, before looking at the messages again. */
const SLICE = 8;
/** The most a move of level 1 to 5 may take, in ms. They look at a few thousand positions, so only a very slow device gets this far. */
const PATIENCE = 2000;
/** Longest line of play it gives. */
const LINE = 12;
/** What `Engine.value` returns when the time ran out. */
const UNFINISHED = -32768;

const port = self as unknown as { postMessage(m: Reply): void; onmessage: ((e: { data: Request }) => void) | null };

let make: () => Engine;
let engine: Engine;
let loaded: { rule: RuleSpec; net: Uint8Array | null };
let player: Player | null = null;
/** the position the questions are about */
let root: Position;
let queue: (Job & { id: number; spent?: number })[] = [];
let busy = false;
let held = false;
let nodes = 0;

/** Lets waiting messages in. Timers would do it too, but browsers hold them back for 4 ms. */
const bell = new MessageChannel();
const breathe = () =>
  new Promise<void>((go) => {
    bell.port1.onmessage = () => go();
    bell.port2.postMessage(0);
  });

type Result = Omit<Reply, 'id' | 'nodes'>;

/** One slice of a job; null means there is more to do. */
function work(j: Job & { spent?: number }): Result | null {
  switch (j.t) {
    case 'root': {
      root = j.pos;
      enter(engine, root);
      const moves = j.every ? engine.rank(60, Infinity, j.ms) : engine.think(60, Infinity, j.ms);
      nodes += engine.nodes();
      return { moves };
    }
    case 'value': {
      // Every slice starts from the top and finds its way back with the help of the table. What the
      // table forgets has to be done again, and with slices of one length some work would never end.
      const spent = j.spent ?? 0;
      const ms = Math.max(SLICE, spent / 8);
      engine.begin(ms);
      const value = engine.value(j.action, j.depth, j.alpha, j.beta);
      nodes += engine.nodes();
      j.spent = spent + ms;
      return value === UNFINISHED ? null : { value };
    }
    case 'play': {
      if (!player) {
        player = new Player(make);
        player.setRule(loaded.rule, loaded.net);
      }
      const moves = player.choose(j.pos, j.level, PATIENCE);
      nodes += player.nodes;
      return { moves };
    }
  }
}

/** The moves expected from here on. Where the table has forgotten what comes next, a moment's thought fills the gap. */
function expected(first: number): number[] {
  const line: number[] = [];
  for (let next: number | undefined = first; next !== undefined && line.length < LINE; next = engine.think(60, Infinity, 2)[0]?.action) {
    for (const a of engine.line(next, LINE - line.length)) {
      engine.apply(a);
      line.push(a);
    }
  }
  enter(engine, root);
  return line;
}

/** Reports a result, together with the nodes searched since the last report. */
function reply(j: { id: number }, r: Result) {
  port.postMessage({ id: j.id, nodes, ...r });
  nodes = 0;
}

async function run() {
  busy = true;
  while (queue.length && !held) {
    const j = queue[0];
    try {
      const r = work(j);
      if (r) {
        queue.shift();
        reply(j, r);
        continue;
      }
    } catch (e) {
      queue = [];
      reply(j, { error: String(e) });
      break;
    }
    await breathe();
  }
  busy = false;
}

port.onmessage = ({ data: m }) => {
  switch (m.t) {
    case 'init':
      make = () => new Engine(m.module);
      engine = make();
      engine.searchInit(m.bits);
      return;
    case 'rule':
      queue = [];
      loaded = m;
      engine.setRule(m.rule);
      engine.setNet(m.net);
      engine.searchClear();
      player?.setRule(m.rule, m.net);
      return;
    case 'drop':
      queue = queue.filter((j) => j.id !== m.id);
      return;
    case 'hold':
      held = m.on;
      break;
    case 'line':
      return reply(m, { line: expected(m.action) });
    // A new position makes everything asked about the old one pointless.
    case 'root':
    case 'play':
      queue = [m];
      nodes = 0;
      break;
    default:
      queue.push(m);
  }
  if (!busy && !held) run();
};
