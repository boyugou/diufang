import { handheld } from '../device';
import type { Scored } from './engine';
import { obvious, pause } from './levels';
import { abortable, browser, type Crew, Pool } from './pool';
import type { RuleSpec } from './rules';
import { DECIDED, type Question, Split } from './split';
import type { Position } from './worker';

/** 1 碎娃, 2 后生, 3 庄稼汉, 4 老把式, 5 高方, 6 方王 */
export type Level = 1 | 2 | 3 | 4 | 5 | 6;

/** How hard the machine may work on level 6, hints and reviews. The other levels cost next to nothing. */
export type Effort = 'light' | 'normal' | 'full';

export interface Thought {
  /** best first; scores belong to the side to move */
  moves: Scored[];
  /** expected continuation, starting with the best move */
  line: number[];
  depth: number;
  nodes: number;
}

export interface Ai {
  /** Loads the rule set and its network into every worker. */
  setRule(r: RuleSpec): Promise<void>;
  /** The move a player of this strength makes. Rejects with an AbortError if aborted. */
  choose(p: Position, level: Level, o?: { signal?: AbortSignal }): Promise<Thought>;
  /** The engine's honest opinion, for hints, the balance thread and reviews. */
  analyse(p: Position, o: { ms: number; signal?: AbortSignal; onUpdate?: (t: Thought) => void }): Promise<Thought>;
  /** Exact scores for every legal move at a shared depth. */
  rank(p: Position, o: { ms: number; signal?: AbortSignal }): Promise<Thought>;
  /** Holds from the next request on, and stretches or shortens the time that request asks for. */
  setEffort(e: Effort): void;
  dispose(): void;
}

interface Allowance {
  /** of the workers the machine has room for */
  share: number;
  /** ms for a move of level 6 */
  move: number;
  /** what becomes of the time that hints and reviews ask for */
  time: number;
}
const EFFORTS: Record<Effort, Allowance> = {
  light: { share: 0.12, move: 1400, time: 0.6 },
  normal: { share: 0.5, move: 2900, time: 1 },
  full: { share: 1, move: 4000, time: 1.5 },
};

/** ms each worker deepens alone before the work is shared out */
const WARM = 20;
const INF = 32000;

/** Phones get fewer workers and smaller tables, and every device keeps cores free for drawing. */
function fit() {
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const small = handheld() || memory < 8;
  return { workers: Math.max(1, Math.min(small ? 4 : 14, cores - (cores > 4 ? 3 : 2))), bits: small ? 18 : 20 };
}

interface Span {
  ms: number;
  onDepth?: (t: Thought) => void;
  /** consulted after every finished depth */
  enough?: (moves: Scored[], ms: number) => boolean;
  /** how far short of the best a move may fall and still be chosen */
  slack?: number;
}

/** Looks deeper and deeper for the best move, with every worker on the same search. */
function deepen(crew: Crew, pos: Position, o: Span): Promise<Thought> {
  const { clock } = crew;
  const began = clock.now();
  return new Promise((resolve) => {
    /** points each move is given for nothing, so that lots decide between moves that are equally good */
    const gifts = new Map<number, number>();
    const gift = (action: number) => gifts.get(action) ?? 0;
    /** what each worker is on; null while it waits for something to do, undefined before it has the position */
    const tasks: ({ q: Question; drop(): void } | null | undefined)[] = [];
    let split: Split | null = null;
    let nodes = 0;
    let stop = false;
    let over = false;

    const settle = (moves: Scored[], done: (t: Thought) => void) => {
      const { action, depth } = moves[0];
      const honest = moves.map((m) => ({ ...m, score: m.score - gift(m.action) }));
      crew.ask(split!.expertOn(action), { t: 'line', action }, (r) => done({ moves: honest, line: r.line!, depth, nodes }));
    };
    const finish = () => {
      stop = true;
      if (over || !split) return;
      over = true;
      cancel();
      for (const t of tasks) t?.drop();
      settle(split.verdict(), resolve);
    };
    const cancel = clock.after(o.ms, () => {
      // With the best move just refuted, a little longer is well spent.
      if (split?.uneasy) clock.after(Math.min(1000, o.ms * 0.35), finish);
      else finish();
    });

    const share = () => {
      const s = split!;
      if (stop || s.settled) return finish();
      tasks.forEach((t, w) => {
        const q = t === null && s.next(w);
        if (!q) return;
        const beta = q.gamma - gift(q.action);
        const drop = crew.ask(w, { t: 'value', action: q.action, depth: q.depth - 1, alpha: beta - 1, beta }, (r) => {
          nodes += r.nodes;
          tasks[w] = null;
          s.answer(q, r.value! + gift(q.action));
          tasks.forEach((x, i) => {
            if (!x || !s.moot(x.q)) return;
            x.drop();
            s.forget(x.q);
            tasks[i] = null;
          });
          share();
        });
        tasks[w] = { q, drop };
      });
    };

    const complete = () => {
      const moves = split!.verdict();
      if (o.enough?.(moves, clock.now() - began)) stop = true;
      if (o.onDepth) settle(moves, (t) => over || o.onDepth!(t));
    };
    for (let w = 0; w < crew.size; w++) {
      crew.ask(w, { t: 'root', pos, ms: Math.min(WARM, o.ms / 4) }, (r) => {
        nodes += r.nodes;
        const moves = r.moves!;
        if (moves.length < 2) {
          cancel();
          return resolve({ moves, line: moves.map((m) => m.action), depth: 0, nodes });
        }
        if (!split) {
          for (const { action } of moves) gifts.set(action, Math.floor(Math.random() * ((o.slack ?? 0) + 1)));
          split = new Split(moves, w, complete);
        }
        tasks[w] = null;
        share();
      });
    }
  });
}

/** Deepens every move on its own, the shallowest first, so that all scores are exact and comparable. */
function survey(crew: Crew, pos: Position, ms: number): Promise<Thought> {
  interface Track {
    action: number;
    /** exact scores, one for each depth from `first` on */
    scores: number[];
    window: [number, number];
    /** whether a search has shown that the score is not below, or not above, the window */
    sure: [boolean, boolean];
    /** how far the window opens on the side where the score fell out of it */
    stride: number;
    busy: boolean;
    worker: number;
  }
  const around = (score: number) => ({ window: [score - 40, score + 40] as [number, number], sure: [false, false] as [boolean, boolean], stride: 160 });
  return new Promise((resolve) => {
    let tracks: Track[] = [];
    let first = 1;
    let nodes = 0;
    let stop = false;
    let over = false;
    const last = (t: Track) => t.scores[t.scores.length - 1];
    const decided = (t: Track) => Math.abs(last(t)) > DECIDED;
    const shared = () => Math.min(...tracks.map((t) => (t.scores.length && decided(t) ? Infinity : t.scores.length)));

    const finish = () => {
      stop = true;
      // Even with no time left, every move gets one honest look.
      if (over || !tracks.length || shared() < 1) return;
      over = true;
      cancel();
      const n = Math.min(shared(), Math.max(...tracks.map((t) => t.scores.length)));
      const depth = n + first - 1;
      const moves = tracks.map((t) => ({ action: t.action, score: t.scores[n - 1] ?? last(t), depth })).sort((a, b) => b.score - a.score);
      const best = tracks.find((t) => t.action === moves[0].action)!;
      crew.ask(best.worker, { t: 'line', action: best.action }, (r) => resolve({ moves, line: r.line!, depth, nodes }));
    };
    const cancel = crew.clock.after(ms, finish);

    const feed = (w: number) => {
      if (stop) finish();
      if (over) return;
      const free = tracks.filter((t) => !t.busy && !(t.scores.length && decided(t)) && t.scores.length < 40 && (!stop || !t.scores.length));
      if (!free.length) return tracks.some((t) => t.busy) ? undefined : finish();
      const low = Math.min(...free.map((t) => t.scores.length));
      const next = free.filter((t) => t.scores.length === low);
      const t = next.find((x) => x.worker === w) ?? next[0];
      const [alpha, beta] = t.window;
      t.busy = true;
      t.worker = w;
      crew.ask(w, { t: 'value', action: t.action, depth: t.scores.length + first - 1, alpha, beta }, (r) => {
        const v = r.value!;
        nodes += r.nodes;
        t.busy = false;
        if (v <= alpha && !t.sure[0]) {
          t.window = [Math.max(-INF, v - t.stride), v + 1];
          t.sure[1] = true;
          t.stride *= 4;
        } else if (v >= beta && !t.sure[1]) {
          t.window = [v - 1, Math.min(INF, v + t.stride)];
          t.sure[0] = true;
          t.stride *= 4;
        } else {
          // A search may contradict an earlier one. Then the edge of the window is as exact as it gets.
          const score = Math.max(alpha + 1, Math.min(beta - 1, v));
          t.scores.push(score);
          Object.assign(t, around(score));
        }
        feed(w);
      });
    };
    for (let w = 0; w < crew.size; w++) {
      crew.ask(w, { t: 'root', pos, ms: Math.min(WARM, ms / 4), every: true }, (r) => {
        nodes += r.nodes;
        const moves = r.moves!;
        if (moves.length < 2) {
          cancel();
          return resolve({ moves, line: moves.map((m) => m.action), depth: 0, nodes });
        }
        if (!tracks.length) {
          const { depth } = moves[0];
          first = Math.max(1, depth);
          tracks = moves.map(({ action, score }) => ({ action, scores: depth ? [score] : [], ...around(score), busy: false, worker: w }));
        }
        feed(w);
      });
    }
  });
}

/** Lets one worker play as somebody of this level would. */
const impersonate = (crew: Crew, pos: Position, level: Exclude<Level, 6>) =>
  new Promise<Thought>((resolve) => {
    crew.ask(0, { t: 'play', pos, level }, (r) => {
      const moves = r.moves!;
      resolve({ moves, line: moves.slice(0, 1).map((m) => m.action), depth: moves[0]?.depth ?? 0, nodes: r.nodes });
    });
  });

/**
 * By how much a move of level 6 may fall short of the best one: a few points at the start of a game,
 * so that no two are alike, and nothing later on.
 */
const slack = (p: Position) => (p.start || p.actions.length > 16 ? 0 : 12);

/** The service itself, on any pool. */
export function serve(pool: Pool, workers: (e: Effort) => number): Ai {
  let effort: Effort = 'normal';
  const time = (ms: number) => ms * EFFORTS[effort].time;
  const king = (crew: Crew, p: Position) => deepen(crew, p, { ms: EFFORTS[effort].move, enough: obvious, slack: slack(p) });
  pool.resize(workers(effort));
  return {
    setRule: (r) => pool.setRule(r),
    async choose(p, level, { signal } = {}) {
      const began = pool.clock.now();
      const t = await pool.run((crew) => (level === 6 ? king(crew, p) : impersonate(crew, p, level)), signal);
      const wait = pause(level, t) - (pool.clock.now() - began);
      await abortable(new Promise<void>((r) => pool.clock.after(wait, r)), signal);
      return t;
    },
    analyse: (p, { ms, signal, onUpdate }) => pool.run((crew) => deepen(crew, p, { ms: time(ms), onDepth: onUpdate }), signal),
    rank: (p, { ms, signal }) => pool.run((crew) => survey(crew, p, time(ms)), signal),
    setEffort(e) {
      effort = e;
      pool.resize(workers(e));
    },
    dispose: () => pool.dispose(),
  };
}

/** `workers` fixes their number, whatever the effort. */
export function createAi(module: WebAssembly.Module, o: { workers?: number } = {}): Ai {
  const most = fit();
  const pool = new Pool(most.bits, browser(module));
  const ai = serve(pool, (e) => o.workers ?? Math.max(1, Math.round(most.workers * EFFORTS[e].share)));
  // A page nobody looks at has no business keeping the machine warm.
  const look = () => pool.hold(document.hidden);
  document.addEventListener('visibilitychange', look);
  look();
  return {
    ...ai,
    dispose() {
      document.removeEventListener('visibilitychange', look);
      ai.dispose();
    },
  };
}
