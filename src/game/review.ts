// What the engine makes of a game that has been played. It does not matter where the game
// came from: the book, a link, a puzzle or a match on two devices.
import { signal } from '@preact/signals';
import type { Ai } from '../engine/ai';
import { fromOf, kindOf, LAST_ACTION, MOVE, Phase, TAKE, toOf, type Engine } from '../engine/engine';
import { encodeRule } from '../engine/rules';
import { aborted } from '../engine/pool';
import { fingerprint } from '../net/fingerprint';
import { list, number, record, sifted, whole, yes } from '../readers';
import { pointName } from '../ui/words';
import { chance } from './match';
import { replay, turnsOf, type Game, type Played, type Turn } from './notation';
import { kept } from './store';

/** A turn that cost whoever played it a good part of the game. */
export interface Knot {
  /** the action that went wrong */
  at: number;
  /** what the engine would have played instead, and how it might have gone on */
  line: number[];
  /** chance of the side that played it, before and after */
  before: number;
  after: number;
}

/** What went wrong, as somebody watching would say it. */
export type Fault =
  /** a shape could have been completed: whether that was a square, or something that takes more than what was completed */
  | { t: 'missed'; square: boolean }
  /** the enemy completed a shape on this point, and need not have been able to */
  | { t: 'gave'; p: number }
  /** the wrong stone was taken */
  | { t: 'take' }
  /** the wrong stone was given up */
  | { t: 'yield' }
  /** another stone should have moved */
  | { t: 'moved' }
  /** the right stone went to the wrong point */
  | { t: 'aimed'; p: number }
  /** the stone was placed on the wrong point */
  | { t: 'placed' };

/** ms for a first look at the whole game, and the least and most for one position. */
const TOTAL = 18_000;
const [QUICK, SLOW] = [110, 400];
/** ms for a second look at a turn that seems to have been a mistake */
const AGAIN = 900;
/** how many turns get a second look */
const DOUBTS = 10;
/** Positions searched per ms from which on a machine sees as much in less time, down to half of it. */
const SWIFT = 10_000;
/** Scores tremble a little from one search to the next. A smaller loss than this is not worth a word. */
const LOSS = 0.15;
const MOST = 7;

const clamp = (n: number, from: number, to: number) => Math.max(from, Math.min(to, n));

/** What is known about a game, so that it need not be worked out twice. */
interface Notes {
  key: number;
  /** chance of the first player at each position by the search alone; -1 where only one action was legal */
  seen: number[];
  knots: Knot[];
  done: boolean;
}
const notes = kept<Notes[]>(
  'reviews',
  [],
  sifted(
    record<Notes>({
      key: whole(0, 0xffffffff),
      seen: list(number(-1, 1), 0, Infinity),
      knots: list(record<Knot>({ at: whole(0, Infinity), line: list(whole(0, LAST_ACTION), 0, Infinity), before: number(0, 1), after: number(0, 1) }), 0, MOST),
      done: yes,
    }),
  ),
);
const SHELF = 40;

export class Review {
  readonly steps: Played[];
  readonly turns: Turn[];
  /**
   * Chance of the first player at each position, from the empty board to the end, or null
   * while nobody has looked. One longer than the list of actions.
   */
  readonly chances = signal<(number | null)[]>([]);
  readonly knots = signal<Knot[]>([]);
  readonly done = signal(false);

  private readonly key: number;
  private seen: number[];
  private abort: AbortController | null = null;
  /** the part of the time that this machine needs */
  private part = 1;

  constructor(
    readonly game: Game,
    private engine: Engine,
    private ai: Ai,
  ) {
    this.steps = replay(engine, game);
    this.turns = turnsOf(this.steps);
    this.key = fingerprint([...encodeRule(game.setup.rule), ...(game.start ?? []), ...game.actions.flatMap((a) => (a > 0xffff ? [a & 255, (a >> 8) & 255, a >> 16] : [a & 255, a >> 8]))]);
    const known = notes.value.find((n) => n.key === this.key);
    this.seen = [...(known?.seen ?? [])];
    this.knots.value = known?.knots ?? [];
    this.done.value = known?.done ?? !this.steps.length;
    this.chances.value = this.settle();
  }

  /** Looks at whatever has not been looked at yet. */
  async start() {
    if (this.done.value || this.abort) return;
    this.abort = new AbortController();
    const { signal } = this.abort;
    try {
      await this.ai.setRule(this.game.setup.rule);
      const n = this.steps.length;
      const ms = clamp(TOTAL / (n + 1), QUICK, SLOW);
      while (this.seen.length <= n) {
        const actions = this.game.actions.slice(0, this.seen.length);
        this.seen.push((await this.look(actions, ms, signal)).chance);
        this.chances.value = this.settle();
      }
      await this.doubt(signal);
      this.done.value = true;
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        // The engine broke down, for want of memory perhaps. It goes on in a while from where it was.
        console.warn(e);
        setTimeout(() => {
          if (signal.aborted) return;
          this.abort = null;
          void this.start();
        }, 3000);
      }
    }
    this.write();
  }

  /** Lets go of the engine at once. What has been found so far is kept. */
  stop() {
    this.abort?.abort();
    this.abort = null;
  }

  private write() {
    const note: Notes = { key: this.key, seen: this.seen.map((c) => +c.toFixed(3)), knots: this.knots.value, done: this.done.value };
    notes.value = [note, ...notes.value.filter((x) => x.key !== this.key)].slice(0, SHELF);
  }

  /** The engine's opinion on the position after these actions. */
  private async look(actions: number[], ms: number, signal: AbortSignal): Promise<{ chance: number; line: number[] }> {
    if (signal.aborted) throw aborted();
    const { start } = this.game;
    replay(this.engine, { ...this.game, actions });
    const v = this.engine.view();
    if (v.phase === Phase.Over) return { chance: v.winner === 2 ? 0.5 : 1 - v.winner, line: [] };
    const began = performance.now();
    const t = await this.ai.analyse({ start: start ? Uint8Array.from(start) : null, actions }, { ms: ms * this.part, signal });
    if (t.nodes) this.part = clamp((SWIFT * (performance.now() - began)) / t.nodes, 0.5, 1);
    if (t.moves.length > 1) return { chance: chance(t, v.side), line: t.line };
    // The engine does not weigh a position with only one way on. The next one tells.
    if (actions.length < this.steps.length) return { chance: -1, line: t.line };
    return t.line.length ? this.look([...actions, t.line[0]], ms, signal) : { chance: 0.5, line: [] };
  }

  /**
   * The chances in the light of what came after. A side can always play what it played, so
   * a position is worth at least as much to whoever moves as the one it led to. After this,
   * a turn can only cost the side that plays it.
   */
  private settle(): (number | null)[] {
    const out: (number | null)[] = Array(this.steps.length + 1).fill(null);
    for (let i = this.seen.length - 1; i >= 0; i--) {
      const own = this.seen[i];
      const next = out[i + 1] ?? null;
      out[i] = own < 0 ? next : next === null ? own : this.sideOf(i) === 0 ? Math.max(own, next) : Math.min(own, next);
    }
    return out;
  }

  /** What the i-th action cost whoever played it. */
  private loss(i: number) {
    const [a, b] = [this.chances.value[i]!, this.chances.value[i + 1]!];
    return this.sideOf(i) === 0 ? a - b : b - a;
  }

  /** Looks again, and longer, at the turns that seem to have cost most. Only what is still a clear loss then is a mistake. */
  private async doubt(signal: AbortSignal) {
    const found = new Map<number, number[]>();
    for (let round = 0; round < DOUBTS; round++) {
      const suspects = this.steps.map((_, i) => i).filter((i) => !found.has(i) && this.loss(i) >= LOSS);
      if (!suspects.length) break;
      const i = suspects.reduce((a, b) => (this.loss(b) > this.loss(a) ? b : a));
      const { actions } = this.game;
      const before = await this.look(actions.slice(0, i), AGAIN, signal);
      const after = await this.look(actions.slice(0, i + 1), AGAIN, signal);
      // If the longer look prefers what was played, then the first one was mistaken, not the player.
      this.seen[i] = before.line[0] === actions[i] ? -1 : before.chance;
      this.seen[i + 1] = after.chance;
      this.chances.value = this.settle();
      found.set(i, before.line);
      const turn = (at: number) => this.turns.find((t) => t.to > at);
      this.knots.value = [...found]
        .filter(([at]) => this.loss(at) >= LOSS)
        .sort(([a], [b]) => this.loss(b) - this.loss(a))
        // The move and the stone it took may both have been wrong. One word per turn is enough.
        .filter(([at], i, all) => all.findIndex(([x]) => turn(x) === turn(at)) === i)
        .slice(0, MOST)
        .sort(([a], [b]) => a - b)
        .map(([at, line]) => {
          const [a, b] = this.chances.value.slice(at, at + 2) as number[];
          return { at, line, before: this.sideOf(at) ? 1 - a : a, after: this.sideOf(at) ? 1 - b : b };
        });
    }
  }

  // ---- what to say about it ----

  sideOf(at: number) {
    return this.steps[at].side;
  }
  name(p: number) {
    return pointName(p, this.game.setup.rule);
  }

  /** The better line, turn by turn. The first turn is without what was already right about the one that was played. */
  private instead({ at, line }: Knot): number[][] {
    const { game, engine } = this;
    const steps = replay(engine, { ...game, actions: [...game.actions.slice(0, at), ...line] });
    const turns = turnsOf(steps).filter((t) => t.to > at);
    // The search may have stopped before the last turn took all it had earned.
    if (turns.length > 1 && engine.view().pending) turns.pop();
    return turns.map((t) => steps.slice(Math.max(t.from, at), t.to).map((s) => s.action));
  }
  /** What the engine would have played there, with its captures. */
  better(k: Knot): number[] {
    return this.instead(k)[0];
  }
  /** The same, the answer to it, and the turn after that: enough to see the point. */
  line(k: Knot): number[] {
    return this.instead(k).slice(0, 3).flat();
  }

  fault(k: Knot): Fault {
    const { game, engine: e } = this;
    const [played, best] = [game.actions[k.at], k.line[0]];
    const at = (actions: number[]) => {
      replay(e, { ...game, actions });
      return e.view();
    };
    const before = game.actions.slice(0, k.at);
    const { yielding, phase } = at(before);
    if (kindOf(played) === TAKE) return { t: yielding ? 'yield' : 'take' };
    const got = e.gain(played);
    if (e.gain(best) > got) return { t: 'missed', square: !got && e.apply(best)!.shapes.every((s) => s.kind === 'square') };
    const reply = this.turns.find((t) => t.from > k.at);
    if (reply && reply.side !== this.sideOf(k.at)) {
      const x = game.actions[reply.from];
      const takes = () => kindOf(x) !== TAKE && e.actions().includes(x) && e.gain(x) > 0;
      at(game.actions.slice(0, reply.from));
      const took = takes();
      at([...before, ...this.better(k)]);
      if (took && !takes()) return { t: 'gave', p: toOf(x) };
    }
    if (phase === Phase.Place) return { t: 'placed' };
    return kindOf(best) === MOVE && fromOf(best) === fromOf(played) ? { t: 'aimed', p: toOf(best) } : { t: 'moved' };
  }
}
