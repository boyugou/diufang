import { describeRule, type Section } from '../content/rules';
import { at, type Engine, fromOf, kindOf, makePosition, mkMove, MOVE, Phase, PLACE, TAKE, toOf, type Side } from '../engine/engine';
import type { RuleSpec } from '../engine/rules';
import type { Mark, MarkKind } from '../scene/marks';

/** One beat of a demonstration: something happens, and gets a moment to sink in. */
export interface Beat {
  act?: number;
  marks?: Mark[];
  /** stones that hop together, to show that they belong together */
  hop?: number[];
  /** seconds before the next beat */
  hold: number;
}

/** A position that belongs to a chapter of the rules, and what happens in it. */
export interface Scene {
  rule: RuleSpec;
  start: Uint8Array;
  beats: Beat[];
}

/** `fresh` is the board before the first stone. */
export type Chapter = Section['id'] | 'fresh';

/** Repeatable, so that a chapter looks the same every time. */
function dice(seed: number) {
  let s = seed * 7919 + 17;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return (s >> 8) / 0x7fffff;
  };
}
const mark = (kind: MarkKind, points: number[]): Mark[] => points.map((p, i) => ({ kind, p, delay: i * 0.06 }));
const other = (s: Side) => (1 - s) as Side;

/**
 * Lays out what the written rules say with real stones. The engine plays along: it knows
 * which stones may go and what a move earns, so nothing is shown that it would not allow.
 */
class Sketch {
  readonly w: number;
  readonly h: number;
  readonly points: number[];
  readonly corners: number[];
  cells: number[];
  private beats: Beat[] = [];
  private start: Uint8Array = new Uint8Array();
  private roll: () => number;

  constructor(
    private e: Engine,
    readonly rule: RuleSpec,
    seed: number,
  ) {
    const [w, h] = [rule.cols, rule.rows];
    this.w = w;
    this.h = h;
    this.points = Array.from({ length: w * h }, (_, p) => p);
    this.corners = [0, w - 1, w * (h - 1), w * h - 1];
    this.cells = this.points.map(() => 0);
    this.roll = dice(seed);
    e.setRule(rule);
  }

  at = (r: number, c: number) => r * this.w + c;
  row = (p: number) => Math.floor(p / this.w);
  col = (p: number) => p % this.w;
  far = (a: number, b: number) => Math.hypot(this.row(a) - this.row(b), this.col(a) - this.col(b));
  /** Distance from the middle of the board. */
  out = (p: number) => Math.hypot(this.row(p) - (this.h - 1) / 2, this.col(p) - (this.w - 1) / 2);
  block = (r: number, c: number) => [this.at(r, c), this.at(r, c + 1), this.at(r + 1, c), this.at(r + 1, c + 1)];
  /** The points one step along a line, the one towards the viewer first. */
  beside(p: number) {
    const [r, c] = [this.row(p), this.col(p)];
    const near = [[r + 1, c], [r, c + 1], [r, c - 1], [r - 1, c]];
    return near.filter(([y, x]) => y >= 0 && x >= 0 && y < this.h && x < this.w).map(([y, x]) => this.at(y, x));
  }
  of = (side: Side) => this.points.filter((p) => this.cells[p] === side + 1);
  put(side: Side, points: number[]) {
    for (const p of points) this.cells[p] = side + 1;
  }
  /** Stones of a side that stand in a shape. */
  formed(side: Side) {
    this.e.load(makePosition(this.cells));
    return this.e.formed(side);
  }

  /**
   * Adds stones that form nothing, spread out the way they lie in a game, or as many as
   * there is room for. The points in `clear` stay empty.
   */
  scatter(side: Side, count: number, clear: number[]) {
    const before = this.formed(side).length;
    const added: number[] = [];
    while (added.length < count) {
      const near = (p: number, all: number[], cap: number) => Math.min(cap, ...all.map((q) => this.far(p, q)));
      const taken = this.points.filter((p) => this.cells[p]);
      const ranked = this.points
        .map((p) => ({ p, score: near(p, taken, 3) + near(p, clear, 2) * 0.5 + this.roll() * 1.3 - (this.beside(p).length < 4 ? 0.7 : 0) }))
        .filter(({ p }) => !this.cells[p] && !clear.includes(p))
        .sort((a, b) => b.score - a.score);
      const found = ranked.find(({ p }) => {
        this.cells[p] = side + 1;
        const loose = this.formed(side).length === before;
        if (!loose) this.cells[p] = 0;
        return loose;
      });
      if (!found) break;
      added.push(found.p);
    }
    return added;
  }

  /** A stone about to complete `shape`: where it will arrive, and an empty point next to it. */
  arrival(shape: number[], last?: number) {
    for (const to of last === undefined ? [...shape].reverse() : [last]) {
      const from = this.beside(to).find((p) => !shape.includes(p) && !this.cells[p]);
      if (from !== undefined) return { from, to, go: mkMove(from, to), back: mkMove(to, from) };
    }
    return null;
  }

  // ---- from here on the engine plays along ----

  begin(start: Uint8Array) {
    this.start = start;
    this.e.load(start);
  }
  /** The first player is to move the stones as they lie; whatever is not needed waits in the piles. */
  moving() {
    const rest = (side: Side) => Math.max(0, this.rule.hand[side] - this.of(side).length);
    this.begin(makePosition(this.cells, { phase: Phase.Move, hand: [rest(0), rest(1)] }));
  }
  /** Before the first stone. */
  fresh() {
    this.e.setRule(this.rule);
    this.begin(this.e.save());
  }
  get view() {
    return this.e.view();
  }
  get options() {
    return this.e.actions();
  }
  /** Plays without showing it: what came before the scene. */
  skip(a: number) {
    this.e.apply(a);
    this.start = this.e.save();
  }
  act(a: number, hold = 0.35) {
    const fx = this.e.apply(a);
    if (!fx) throw new Error(`Not legal in a demonstration: ${a}`);
    this.beats.push({ act: a, hold });
    return fx;
  }
  show(beat: Beat) {
    this.beats.push(beat);
  }
  /** Takes everything this side has earned, the highest ranking stones first. */
  pinch(rank: (p: number) => number, hold = 0.25) {
    const { side } = this.view;
    const taken: number[] = [];
    while (this.view.pending && this.view.side === side) {
      const p = this.options.map(toOf).reduce((a, b) => (rank(b) > rank(a) ? b : a));
      this.act(TAKE | at(p), hold);
      taken.push(p);
    }
    return taken;
  }
  /** Some short, harmless move for whoever is to move, away from the points in `clear`. */
  idle(clear: number[]) {
    if (this.view.phase !== Phase.Move) return false;
    const moves = this.options.filter((a) => kindOf(a) === MOVE && !this.e.gain(a) && !clear.includes(toOf(a)));
    const score = (a: number) => Math.min(3, ...clear.map((p) => this.far(p, toOf(a)))) - this.far(fromOf(a), toOf(a)) + this.roll();
    const ranked = moves.map((a) => ({ a, score: score(a) })).sort((x, y) => y.score - x.score);
    if (!ranked.length) return false;
    this.act(ranked[0].a, 0.3);
    return true;
  }
  scene(): Scene {
    return { rule: this.rule, start: this.start, beats: this.beats };
  }
}

/** The first arrangement that comes out as intended. */
function attempt(make: (seed: number) => Scene | null): Scene | null {
  for (let seed = 1; seed <= 24; seed++) {
    const scene = make(seed);
    if (scene) return scene;
  }
  return null;
}

/** Demonstrations go on where a real game might be over. */
const lax = (r: RuleSpec): RuleSpec => ({ ...r, loseBelow: 1, quiet: 0 });

/** A square closes, a stone goes, and the enemy is left with too few. */
const goal = (e: Engine, rule: RuleSpec) =>
  attempt((seed) => {
    const s = new Sketch(e, { ...rule, quiet: 0 }, seed);
    const mine = s.block(Math.floor((s.h - 2) / 2), Math.floor((s.w - 2) / 2));
    const way = s.arrival(mine)!;
    s.put(0, [...mine.filter((p) => p !== way.to), way.from]);
    s.scatter(1, rule.loseBelow, [way.to]);
    s.scatter(0, rule.loseBelow - 3, [way.to]);
    s.moving();
    if (s.act(way.go, 0.5).surrounded.length) return null;
    s.pinch((p) => s.row(p) - s.out(p) * 0.3, 0.5);
    const { phase, winner, cells } = s.view;
    if (phase !== Phase.Over || winner !== 0) return null;
    s.show({ marks: mark('cross', s.points.filter((p) => cells[p] === 2)), hold: 1 });
    return s.scene();
  });

/** Taking turns until a square closes, and what comes of it in this rule set. */
const place = (e: Engine, rule: RuleSpec) =>
  attempt((seed) => {
    const s = new Sketch(e, rule, seed);
    // On an odd board this square has the centre as its first point.
    const mine = s.block(Math.floor((s.h - 1) / 2), Math.floor((s.w - 1) / 2));
    s.put(0, mine);
    const theirs = s.scatter(1, 4, rule.noCorners ? s.corners : []);
    s.fresh();
    [mine[0], mine[3], mine[1]].forEach((p, i) => {
      s.act(PLACE | at(p), 0.12);
      s.act(PLACE | at(theirs[i]), 0.12);
    });
    if (rule.placeMode) {
      if (s.act(PLACE | at(mine[2]), 0.6).surrounded.length) return null;
      const [gone] = s.pinch((p) => s.row(p), 0.5);
      if (gone !== undefined && rule.placeMode === 2) s.show({ marks: mark('cross', [gone]), hold: 0.9 });
      // A point is free again where stones are lifted at once.
      const next = PLACE | at(gone !== undefined && rule.placeMode === 1 ? gone : theirs[3]);
      if (s.options.includes(next)) s.act(next, 0.4);
    }
    return s.scene();
  });

/** Every shape that scores: its last stone arrives, and as many stones go as it is worth. */
const form = (e: Engine, rule: RuleSpec) =>
  describeRule(rule)
    .find((x) => x.id === 'form')!
    .shapes!.map((shape) =>
      attempt((seed) => {
        const s = new Sketch(e, lax(rule), seed);
        const way = s.arrival(shape.cells, shape.last);
        if (!way) return null;
        s.put(0, [...shape.cells.filter((p) => p !== way.to), way.from]);
        s.scatter(1, shape.gain + 2, [way.to]);
        s.moving();
        const fx = s.act(way.go, 0.55);
        if (fx.gain !== shape.gain || fx.surrounded.length) return null;
        s.pinch((p) => s.row(p), 0.1);
        return s.scene();
      }),
    );

/** Which stones may go: with loose ones about, and with none left. Then how a group is surrounded. */
function take(e: Engine, rule: RuleSpec) {
  const versus = (loose: number) =>
    attempt((seed) => {
      const s = new Sketch(e, lax(rule), seed);
      const mine = s.block(Math.max(2, s.h - 3), Math.max(2, s.w - 3));
      const theirs = s.block(+(s.h > 5), +(s.w > 5));
      s.put(1, theirs);
      const way = s.arrival(mine)!;
      s.put(0, [...mine.filter((p) => p !== way.to), way.from]);
      s.scatter(1, loose, [way.to]);
      s.moving();
      if (s.act(way.go, 0.4).surrounded.length) return null;
      const free = s.options.filter((a) => kindOf(a) === TAKE).map(toOf);
      const safe = theirs.filter((p) => !free.includes(p));
      if (safe.length) s.show({ hop: safe, hold: 0.55 });
      if (free.length) s.show({ marks: mark('choice', free), hold: 1.1 });
      s.pinch((p) => s.row(p) + (theirs.includes(p) ? s.w : 0), 0.4);
      return s.scene();
    });
  const surround = () =>
    attempt((seed) => {
      const s = new Sketch(e, lax(rule), seed);
      const [r, c] = [Math.floor((s.h - 1) / 2), Math.floor((s.w - 2) / 2)];
      const group = [s.at(r, c), s.at(r, c + 1)];
      const ring = [...new Set(group.flatMap((p) => s.beside(p)))].filter((p) => !group.includes(p));
      s.put(1, group);
      const way = s.arrival([...ring, ...group], s.at(r + 1, c + 1));
      if (!way) return null;
      s.put(0, [...ring.filter((p) => p !== way.to), way.from]);
      s.scatter(1, 2, [way.to]);
      s.moving();
      s.show({ hop: group, hold: 0.6 });
      const fx = s.act(way.go, 0.8);
      return fx.surrounded.length === group.length && !fx.gain ? s.scene() : null;
    });
  return [versus(2), ...(rule.protect === 2 ? [] : [versus(0)]), ...(rule.surround ? [surround()] : [])];
}

/** All stones of both hands on the board without a shape among them, or one square of the first player's. */
function crowd(s: Sketch, scored: boolean) {
  const { rule } = s;
  const middle = rule.centerFirst && s.w % 2 && s.h % 2 ? (s.points.length - 1) / 2 : -1;
  const clean = () => !s.formed(0).length && !s.formed(1).length;
  const inward = [...s.points].sort((a, b) => s.out(a) - s.out(b));
  /** Turns a stone of one side into one of the other's, or takes it away, if that forms nothing. */
  const turn = (side: Side, to: 0 | 1 | 2, order: number[]) =>
    order.some((p) => {
      if (s.cells[p] !== side + 1 || p === middle) return false;
      s.cells[p] = to;
      if (clean()) return true;
      s.cells[p] = side + 1;
      return false;
    });
  for (let shift = 0; shift < 4; shift++) {
    // Pairs, moved along by two in every row, never line up.
    s.cells = s.points.map((p) => (rule.noCorners && s.corners.includes(p) ? 0 : (s.col(p) + 2 * s.row(p) + shift) % 4 < 2 ? 1 : 2));
    if ((middle >= 0 && s.cells[middle] !== 1) || !clean()) continue;
    const over = (side: Side) => s.of(side).length - rule.hand[side];
    const outward = [...inward].reverse();
    let going = true;
    while (going && (over(0) > 0 || over(1) > 0)) {
      const side: Side = over(0) > 0 ? 0 : 1;
      going = turn(side, over(other(side)) < 0 ? ((2 - side) as 1 | 2) : 0, outward);
    }
    if (over(0) || over(1)) continue;
    if (!scored) return true;
    // Every small square holds two stones of each side. The first player gets one near the middle
    // whole, and gives as many stones back elsewhere.
    const mixed = [...s.cells];
    const seats = inward.filter((p) => s.row(p) < s.h - 1 && s.col(p) < s.w - 1).map((p) => s.block(s.row(p), s.col(p)));
    const made = seats.some((square) => {
      s.cells = [...mixed];
      if (square.some((p) => !s.cells[p])) return false;
      const gained = square.filter((p) => s.cells[p] === 2);
      const closed = () => s.formed(0).length === 4 && !s.formed(1).length;
      s.put(0, gained);
      return (
        closed() &&
        gained.every(() =>
          outward.some((p) => {
            if (s.cells[p] !== 1 || square.includes(p) || p === middle) return false;
            s.cells[p] = 2;
            if (closed()) return true;
            s.cells[p] = 1;
            return false;
          }),
        )
      );
    });
    if (made) return true;
  }
  return false;
}

/** The last stone goes down, each side pinches what it is owed, and the first gap is used. */
function press(e: Engine, rule: RuleSpec) {
  // On a board this full, surrounding would empty it long before.
  const s = new Sketch(e, { ...rule, surround: 0 }, 1);
  if (!crowd(s, rule.placeMode === 3)) return null;
  const queue = ([0, 1] as Side[]).map((side) => s.of(side).sort((a, b) => s.out(b) - s.out(a)));
  // The centre goes first if it has to; otherwise it is left for last.
  if (rule.centerFirst && s.w % 2 && s.h % 2) queue[0].unshift(queue[0].pop()!);
  s.fresh();
  for (let left = queue[0].length + queue[1].length; left > 1; left--) s.skip(PLACE | at(queue[s.view.side].shift()!));
  const last = queue[s.view.side].shift();
  if (last === undefined) return null;
  s.act(PLACE | at(last), 0.7);
  while (s.view.phase === Phase.Press) s.pinch((p) => -s.out(p), 0.5);
  s.idle([]);
  return s.scene();
}

/** How far a stone goes, and how a square is opened and closed again. */
function move(e: Engine, rule: RuleSpec) {
  const walk = () =>
    attempt((seed) => {
      const s = new Sketch(e, lax(rule), seed);
      const from = s.at(s.h - 2, 0);
      const [r, c] = [(s.h - 1) / 2, (s.w - 1) / 2];
      const lane = s.points.filter((p) => s.row(p) === s.h - 2 || s.col(p) === s.w - 1);
      s.put(0, [from]);
      if (rule.palace) s.put(0, [s.at(r, c)]);
      const slant = rule.palace ? [s.at(r + 1, c + 1)] : [];
      s.scatter(1, 3, [...lane, ...slant]);
      s.scatter(0, 1, [...lane, ...slant]);
      s.moving();
      if (rule.palace) {
        s.act(mkMove(s.at(r, c), slant[0]), 0.4);
        if (!s.idle([...lane, ...slant])) return null;
      }
      // Along the row and up the side, as far as this rule set lets it go at once.
      let at = from;
      for (const line of [(p: number) => s.row(p) === s.row(at), (p: number) => s.col(p) === s.col(at)]) {
        const ways = s.options.filter((a) => fromOf(a) === at && line(toOf(a)) && !e.gain(a));
        if (!ways.length) return null;
        const go = ways.reduce((a, b) => (s.far(at, toOf(b)) > s.far(at, toOf(a)) ? b : a));
        if (s.act(go, 0.35).surrounded.length) return null;
        at = toOf(go);
        if (!s.idle(lane)) return null;
      }
      return s.scene();
    });
  const reopen = () =>
    attempt((seed) => {
      const s = new Sketch(e, lax(rule), seed);
      const mine = s.block(Math.floor((s.h - 2) / 2), Math.floor((s.w - 2) / 2));
      const way = s.arrival(mine)!;
      const clear = [way.from, ...s.beside(way.to)];
      s.put(0, mine);
      s.scatter(1, rule.square + 3, [way.from]);
      s.moving();
      // Where a repeat does not count, the second time shows it.
      for (let round = 0; round < (rule.repeat ? 2 : 1); round++) {
        s.act(way.back, 0.3);
        if (!s.idle(clear)) return null;
        const fx = s.act(way.go, 0.55);
        if (fx.surrounded.length || fx.barred !== round > 0) return null;
        s.pinch((p) => s.row(p), 0.3);
        if (!round && rule.repeat && !s.idle(clear)) return null;
      }
      return s.scene();
    });
  return [walk(), reopen()];
}

/** The enemy is shut in, and what happens then. */
const end = (e: Engine, rule: RuleSpec) =>
  attempt((seed) => {
    // As many stones as it takes to be still in the game, unless that is more than a corner holds.
    const count = Math.max(3, rule.loseBelow + +(rule.stuck === 2));
    const [across, down] = [Math.ceil(count / 2), Math.floor(count / 2) - 1];
    if (rule.surround || across > rule.cols - 2 || down > rule.rows - 2) return null;
    const s = new Sketch(e, { ...rule, quiet: 0 }, seed);
    const shut = s.points.filter((p) => (s.row(p) === 0 && s.col(p) <= across) || (s.col(p) === 0 && s.row(p) <= down));
    const ring = s.points.filter((p) => !shut.includes(p) && s.beside(p).some((q) => shut.includes(q)));
    s.put(1, shut);
    const way = s.arrival([...ring, ...shut], s.at(1, Math.min(seed, across)));
    if (!way) return null;
    s.put(0, [...ring.filter((p) => p !== way.to), way.from]);
    s.scatter(0, rule.loseBelow + 1 - ring.length, [way.to]);
    s.moving();
    if (s.act(way.go, 0.7).shapes.length) return null;
    const { phase, yielding, again } = s.view;
    if (phase === Phase.Over) {
      s.show({ marks: mark('cross', shut), hold: 1 });
      return s.scene();
    }
    if (!yielding && !again) return null;
    // In another exchange the side that is shut in opens a way out for itself, and then loses a stone too.
    s.pinch((p) => (ring.includes(p) ? s.row(p) : -1), 0.6);
    if (again) s.pinch((p) => -s.row(p) - s.col(p), 0.6);
    return s.idle([]) ? s.scene() : null;
  }) ?? goal(e, rule);

function fresh(e: Engine, rule: RuleSpec) {
  const s = new Sketch(e, rule, 1);
  s.fresh();
  return s.scene();
}

/**
 * What a chapter looks like on the board, one scene after another. The chapter about shapes has
 * one for each shape, in the order of the text; null where a board has no room for it.
 */
export function scenesFor(e: Engine, rule: RuleSpec, chapter: Chapter): (Scene | null)[] {
  switch (chapter) {
    case 'goal':
      return [goal(e, rule)];
    case 'place':
      return [place(e, rule)];
    case 'form':
      return form(e, rule);
    case 'take':
      return take(e, rule);
    case 'press':
      return [press(e, rule)];
    case 'move':
      return move(e, rule);
    case 'end':
      return [end(e, rule)];
    case 'fresh':
      return [fresh(e, rule)];
  }
}
