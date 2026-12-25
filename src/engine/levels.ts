import { Engine, fromOf, kindOf, MATE, MOVE, Phase, TAKE, toOf, type Scored } from './engine';
import type { Level } from './ai';
import { netFor, type RuleSpec } from './rules';
import type { Position } from './worker';

/** How somebody who does not calculate like a machine looks at the board. */
interface Eye {
  /** judges shapes by rule of thumb instead of with the trained network */
  plain: boolean;
  /** how many moves catch the eye and get a second look */
  width: number;
  /** how far that second look goes: 1 sees the opponent's reply, 2 one's own answer as well */
  depth: number;
  /** chance of overlooking a capture that is right under one's nose */
  miss: number;
  /** how far a capture stands out from the other moves on top of its real value: per stone, in units of the unevenness */
  greed: number;
  /** pull towards the last stone, per line of distance */
  near: number;
  /** how much of the unevenness there is at the first stone, where little is at stake; all of it once the hands are empty */
  opening: number;
}

/** Levels 1 to 5. What they look at is counted, not timed, so each is equally strong on every machine. */
const EYES: Eye[] = [
  { plain: true, width: 1, depth: 1, miss: 0.5, greed: 1.94, near: 50, opening: 1 },
  { plain: true, width: 4, depth: 1, miss: 0.26, greed: 2, near: 28, opening: 0.5 },
  { plain: true, width: 7, depth: 2, miss: 0.07, greed: 2, near: 7, opening: 0.25 },
  { plain: false, width: 6, depth: 2, miss: 0.04, greed: 3, near: 4, opening: 0.25 },
  { plain: false, width: 10, depth: 4, miss: 0.01, greed: 2.5, near: 0, opening: 0.25 },
];

/**
 * How uneven the judgement of the five is, by the network they play with; 256 is the difference
 * between an even game and a clear edge. Matches settled the numbers, and scripts/levels.mjs finds new
 * ones after training: every level wins about three games in four against the one below. The same eye
 * would be worth far more on a large board, where a game is long and leaves the weaker side more
 * chances to go wrong.
 */
export const WHIMS: Record<string, number[]> = {
  qifang: [155, 145, 124, 378, 270],
  wufang: [155, 120, 92, 400, 242],
  shiwufang: [155, 123, 113, 152, 95],
  qiafang: [155, 131, 110, 179, 112],
  ningxia: [155, 107, 88, 304, 212],
  xinjiang: [155, 94, 65, 303, 208],
  yanan: [155, 113, 75, 377, 252],
  liuzhou: [155, 126, 106, 394, 249],
  wuhu: [155, 156, 138, 730, 463],
  dabian: [155, 121, 113, 532, 355],
  weifang: [155, 145, 119, 286, 202],
};
/** The same where there is no network, and rules of thumb have to do for everybody. */
const UNTRAINED = [155, 135, 97, 26, 19];

const INF = 32000;

/** When level 6 need not think on: nothing else comes close, and it has not for a while. */
export const obvious = (m: Scored[], ms: number) => ms > 600 && m[0].depth > 6 && m[0].score - m[1].score > 350;

/** ms a person would take over a move: a beat when there is no choice, longer when it is close. */
export function pause(level: Level, t: { moves: Scored[] }): number {
  const [best, second] = t.moves;
  if (!second) return 350 + 250 * Math.random();
  const lead = Math.min(1, Math.max(0, best.score - second.score) / 400);
  const taking = kindOf(best.action) === TAKE ? 0.7 : 1;
  return [700, 800, 1000, 1200, 1500, 1500][level - 1] * taking * (1.25 - 0.6 * lead) * (0.75 + 0.6 * Math.random());
}

/** Puts an engine into a position, with its history. */
export function enter(e: Engine, p: Position) {
  if (p.start) e.load(p.start);
  else e.reset();
  for (const a of p.actions) e.apply(a);
}

/** Normally distributed around 0 with spread 1. */
const chance = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

/** Plays every level but the last, inside one worker and equally well on every machine. */
export class Player {
  /** positions looked at for the last move */
  nodes = 0;
  /** the row of `WHIMS` in use; scripts/levels.mjs tries out others */
  whims = UNTRAINED;
  // Engines of its own. The worker's big table remembers what hints and level 6 have worked out,
  // which is more on a faster machine, and the lower levels would play the stronger for it.
  private plain: Engine;
  private trained: Engine;
  private cols = 0;
  /** stones both sides have in hand at the start */
  private stones = 0;
  /** Nobody is equally sharp every day: how much slips in this game, compared with usual. */
  private form = 1;

  constructor(make: () => Engine) {
    this.plain = make();
    this.trained = make();
    this.plain.searchInit(12);
    this.trained.searchInit(16);
  }

  setRule(r: RuleSpec, net: Uint8Array | null) {
    this.cols = r.cols;
    this.stones = r.hand[0] + r.hand[1];
    for (const e of [this.plain, this.trained]) {
      e.setRule(r);
      e.searchClear();
    }
    this.plain.setNet(null);
    // The networks have only seen games that fill the board. With fewer stones they mislead a short
    // look, and level 4 would be no better than level 3.
    const full = this.stones > 0.9 * r.cols * r.rows;
    const fits = this.trained.setNet(full ? net : null);
    this.whims = (fits && WHIMS[netFor(r)?.id ?? '']) || UNTRAINED;
  }

  private gap(a: number, b: number) {
    const n = this.cols;
    return Math.max(Math.abs((a % n) - (b % n)), Math.abs(Math.floor(a / n) - Math.floor(b / n)));
  }

  /**
   * What the opponent's best answer is worth to him, of those that are not overlooked. Once one of
   * them is worth `enough`, the rest do not matter.
   */
  private answer(e: Engine, depth: number, enough: number, overlooked: (a: number) => boolean, ms: number): number {
    const all = e.think(0, Infinity, Infinity);
    const seen = all.filter((r) => !overlooked(r.action));
    const replies = seen.length ? seen : all.slice(0, 1);
    let best = -INF;
    e.begin(ms);
    for (const { action } of replies) {
      const exact = () => e.value(action, depth - 1, best, enough);
      // Whether it is better still is a cheaper question than how good it is.
      let v = best === -INF ? exact() : e.value(action, depth - 1, best, best + 1);
      if (best > -INF && v > best && v < enough) v = exact();
      if (v < -INF) break;
      best = Math.max(best, v);
      if (best >= enough) break;
    }
    this.nodes += e.nodes();
    return best === -INF ? replies[0].score : best;
  }

  /** Picks a move, in no more than `ms`. That is ample: only a very slow device has to cut its thinking short. */
  choose(pos: Position, level: Exclude<Level, 6>, ms: number): Scored[] {
    const until = performance.now() + ms;
    const eye = EYES[level - 1];
    if (pos.actions.length < 4) this.form = Math.exp(0.4 * chance());
    const e = eye.plain ? this.plain : this.trained;
    const play = (extra: number[]) => {
      enter(e, pos);
      for (const a of extra) e.apply(a);
    };
    const last = [...pos.actions].reverse().find((a) => kindOf(a) !== TAKE);
    const here = last === undefined ? -1 : toOf(last);

    // What escapes notice does so for the whole turn, whichever move is being considered.
    const noticed = new Map<number, boolean>();
    const overlooks = (a: number, share: number) => {
      let seen = noticed.get(a);
      if (seen === undefined) {
        const slide = kindOf(a) === MOVE ? this.gap(fromOf(a), toOf(a)) - 1 : 0;
        const away = here < 0 ? 0 : Math.max(0, this.gap(here, toOf(a)) - 1);
        seen = Math.random() >= Math.min(0.85, eye.miss * this.form * share * (1 + 0.6 * slide + 0.3 * away));
        noticed.set(a, seen);
      }
      return !seen;
    };
    const gain = (a: number) => (kindOf(a) === TAKE ? 0 : e.gain(a));

    this.nodes = 0;
    play([]);
    const { side, phase, hand } = e.view();
    const begun = phase === Phase.Place ? 1 - (hand[0] + hand[1]) / this.stones : 1;
    const whim = this.whims[level - 1] * this.form * (eye.opening + (1 - eye.opening) * begun);
    const glance = e.think(0, Infinity, Infinity);
    if (glance.length < 2) return glance;
    const drawn = glance
      .map((m) => {
        const stones = gain(m.action);
        const pull = here < 0 ? 0 : eye.near * this.gap(here, toOf(m.action));
        const lean = Math.round(stones * eye.greed * this.whims[level - 1] - pull + whim * chance());
        // One's own chances are easier to see than the other side's.
        return { ...m, lean, seen: !stones || !overlooks(m.action, 0.5) };
      })
      .filter((m, _, all) => m.seen || all.every((x) => !x.seen))
      .sort((a, b) => b.score + b.lean - a.score - a.lean);

    let best = -INF;
    return drawn
      .slice(0, eye.width)
      .map(({ action, lean }) => {
        play([action]);
        let v = e.view();
        while (v.phase !== Phase.Over && v.side === side) {
          e.apply(e.think(0, Infinity, Infinity)[0].action);
          v = e.view();
        }
        if (v.phase === Phase.Over) return { action, score: v.winner === side ? MATE : v.winner === 2 ? 0 : -MATE, depth: 1 };
        const overlooked = (a: number) => gain(a) > 0 && overlooks(a, 1);
        const seems = lean - this.answer(e, eye.depth, Math.min(INF, lean - best), overlooked, until - performance.now());
        // However tempting the rest looks, nobody passes over a win on the spot.
        const score = Math.max(1 - MATE, Math.min(MATE - 1, seems));
        best = Math.max(best, score);
        return { action, score, depth: eye.depth + 1 };
      })
      .sort((a, b) => b.score - a.score);
  }
}
