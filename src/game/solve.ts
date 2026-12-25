import { signal } from '@preact/signals';
import { audio } from '../audio';
import type { Puzzle } from '../content/puzzles';
import type { Ai } from '../engine/ai';
import { DRAW, fromOf, kindOf, MOVE, Phase, TAKE, toOf, winChance, type Engine, type Shape, type Side } from '../engine/engine';
import { enter } from '../engine/levels';
import { presetById } from '../engine/rules';
import type { Mark } from '../scene/marks';
import { suggestion } from './match';
import { daily, learned, records, settings, solved, tried, type Solved } from './store';
import type { Table } from './table';

// ---- what happens in a turn ----

/** One side's turn with its captures, and what it brought about. */
export interface Turn {
  side: Side;
  /** the actions from here up to, but not including, `to` */
  from: number;
  to: number;
  /** completed, without those the repetition rule denies */
  shapes: Shape[];
  surrounded: number[];
  /** stones it cost the other side, those that were surrounded among them */
  took: number;
  /** own stones lifted, because the other side could not move */
  gave: number;
  /** it stands where the other side could have completed a shape */
  shut: boolean;
  /** points where this side can complete a shape next, and could not before */
  opens: number;
  /** how it ended the game, as the engine puts it, or 0 */
  end: number;
}

/** Points where `who` could complete a shape if it were their turn. */
function doors(e: Engine, who: Side): number[] {
  const v = e.view();
  if (v.phase === Phase.Over) return [];
  const here = e.save();
  // Everything else stays as it is, for by some rules it matters which shape has scored last.
  const there = here.slice();
  there.set([who, v.phase === Phase.Place ? Phase.Place : Phase.Move, 0, 0]);
  e.load(there);
  const out = e.actions().filter((a) => e.gain(a) > 0);
  e.load(here);
  return [...new Set(out.map(toOf))];
}

/** Reads a list of actions as turns. */
export function turnsOf(e: Engine, start: Uint8Array, actions: number[]): Turn[] {
  e.load(start);
  const out: Turn[] = [];
  for (let i = 0; i < actions.length; ) {
    let v = e.view();
    const { side, phase } = v;
    const theirs = doors(e, (1 - side) as Side);
    const mine = doors(e, side);
    const t: Turn = { side, from: i, to: i, shapes: [], surrounded: [], took: 0, gave: 0, shut: false, opens: 0, end: 0 };
    do {
      const a = actions[i++];
      const effect = e.apply(a);
      if (!effect) throw new Error(`Not legal here: ${a}`);
      if (kindOf(a) !== TAKE) t.shut = theirs.includes(toOf(a));
      else if (v.yielding) t.gave++;
      else t.took++;
      t.took += effect.surrounded.length;
      t.surrounded.push(...effect.surrounded);
      t.shapes.push(...effect.shapes.filter((s) => !s.barred));
      v = e.view();
    } while (i < actions.length && v.side === side && v.phase === phase && v.pending > 0);
    t.to = i;
    t.end = v.phase === Phase.Over ? v.end : 0;
    t.opens = doors(e, side).filter((p) => !mine.includes(p)).length;
    out.push(t);
  }
  return out;
}

// ---- solving ----

export type State =
  | 'ask' // the solver is to choose
  | 'busy' // stones are on their way
  | 'look' // the engine takes a second look at a move the book does not have
  | 'spoil' // a wrong move has been answered and is about to be taken back
  | 'solved'
  | 'shown'; // given up: the line can be stepped through

/** What became of a move that was not the answer. */
export interface Why {
  /** a good move, only not the best: nothing to hold against anybody */
  near: boolean;
  mine: Turn;
  /** how the other side answers, if there is anything left to answer */
  theirs: Turn | null;
  /** the solver's chances with the right move and after this one, or null if the engine could not say */
  fall: [from: number, to: number] | null;
  /** the stones the solver gains by this move and what the engine expects to follow; below zero, loses */
  gain: number;
}

/** How much worse a move may come out and still be called just as good. Where there is little to hold on to, less. */
const slack = (worth: number) => Math.min(0.08, worth * 0.3);
/** Chances that still make a move a good one. */
const FINE = 0.72;
const hush = (e: unknown) => {
  if ((e as Error).name !== 'AbortError') throw e;
};

/** Somebody at work on a puzzle. The right moves are answered from the book, all others are tried out for real. */
export class Solve {
  readonly state = signal<State>('ask');
  /** about the last move that was not it, until another one is tried */
  readonly why = signal<Why | null>(null);
  readonly misses = signal(0);
  /** the most that has been given away: 1 which stone, 2 the move, 3 the solution */
  readonly help = signal(0);
  /** what has been given away about the action at `at` */
  readonly clue = signal<{ at: number; size: 1 | 2 } | null>(null);
  /** the rest of the line has been played by itself, and nothing more is to come */
  readonly through = signal(false);
  /** solved with a move that is not in the book, but no worse */
  readonly own = signal(false);
  /** the solver has left the book in this turn */
  readonly stray = signal(false);
  /** right turns so far, out of `goal` */
  readonly found = signal(0);
  readonly goal: number;
  readonly turns: Turn[];

  /** how much of the line is on the board when the solver is to choose; wrong moves are taken back to here */
  private at = 0;
  private run = 0;
  private quit = new AbortController();
  private wake: (() => void) | null = null;
  private worth: Promise<number> = Promise.resolve(1);
  /** what earlier visits took */
  private before: { tries: number; help: number };

  constructor(
    readonly table: Table,
    private ai: Ai,
    /** an engine of its own to try things out on */
    private scout: Engine,
    readonly puzzle: Puzzle,
    private o: {
      /** the day this is the puzzle of, if it is a daily one, and whether that day has gone by */
      day: number | null;
      late?: boolean;
      /** play the rest of the line without being asked */
      auto: boolean;
      /** stretches all pauses */
      pace?: number;
    },
  ) {
    this.before = tried.value[puzzle.id] ?? { tries: 0, help: 0 };
    scout.setRule(this.rule);
    this.turns = turnsOf(scout, puzzle.start, puzzle.line);
    this.goal = this.turns.filter((t) => t.side === puzzle.side && t.from < puzzle.ask).length;
  }

  private get rule() {
    return presetById(this.puzzle.rule)!.engine;
  }
  get day() {
    return this.o.day;
  }
  get tries() {
    return this.before.tries + this.misses.value + 1;
  }
  /** The last turn of the line that is on the board, or the one under way. */
  get last(): Turn | null {
    return this.turns.filter((t) => t.from < this.table.at.value).pop() ?? null;
  }

  /** Puts the puzzle on the table, as far as it has come. */
  open(seconds = 0.7) {
    const { table, puzzle } = this;
    this.stop();
    // Other pages have tried out things of their own meanwhile.
    this.scout.setRule(this.rule);
    if (this.state.value !== 'solved' && this.state.value !== 'shown') {
      // It may have been left while the last stone was still falling.
      const over = this.at >= puzzle.ask;
      this.state.value = over ? 'solved' : 'ask';
      this.found.value = over ? this.goal : this.turns.filter((t) => t.side === puzzle.side && t.to <= this.at).length;
      this.own.value = false;
    }
    this.stray.value = false;
    table.onChoose = (a) => void this.choose(a);
    table.hands.value = this.state.value === 'ask' ? puzzle.side : 'none';
    table.open(this.rule, { start: puzzle.start, actions: puzzle.line.slice(0, this.at), seconds });
    void this.ai.setRule(this.rule);
    this.price();
    this.point();
  }

  /** Finds out what the line in the book is worth, to hold other moves against. */
  private price() {
    const { wins, line } = this.puzzle;
    this.worth = wins ? Promise.resolve(1) : this.weigh(line, 250).then((w) => w.share);
    this.worth.catch(() => {});
  }

  /** Drops whatever is going on. The table stays as it is: it may already belong to another page. */
  stop() {
    this.run++;
    this.quit.abort();
    this.quit = new AbortController();
    this.table.help.value = settings.value.help;
    this.hurry();
  }

  /** Ends the pause under way. */
  hurry() {
    this.wake?.();
  }
  private rest(ms: number) {
    return new Promise<void>((r) => {
      this.wake = r;
      setTimeout(r, ms * (this.o.pace ?? 1));
    });
  }

  private async choose(a: number) {
    const { table, puzzle } = this;
    if (this.state.value !== 'ask') return;
    this.why.value = null;
    table.help.value = settings.value.help;
    if (!this.stray.value && a !== puzzle.line[this.at]) this.stray.value = true;
    const was = table.view.value;
    const landed = table.act(a);
    const now = table.view.value;
    const more = now.side === was.side && now.phase === was.phase && now.pending > 0;
    if (!this.stray.value) this.at++;
    if (!this.stray.value && this.at >= puzzle.ask) return this.finish(landed);
    if (more) return;
    if (this.stray.value && !this.rejoined()) return this.judge(landed);
    this.stray.value = false;
    this.found.value++;
    if (this.at >= puzzle.ask) return this.finish(landed);
    return this.reply(landed);
  }

  /** Whether the stones stand as in the book after all, the captures only made in another order. */
  private rejoined() {
    const { start, line } = this.puzzle;
    const to = this.turns.find((t) => t.to > this.at)!.to;
    const after = (actions: number[]) => {
      enter(this.scout, { start, actions });
      return this.scout.save().join();
    };
    if (this.table.at.value !== to || after(this.table.actions) !== after(line.slice(0, to))) return false;
    this.at = to;
    return true;
  }

  /**
   * The other side's best answer, given like somebody who saw the move coming. The solver may go on
   * as soon as the last stone is on its way, and at once where there is nothing to answer.
   */
  private async reply(landed: Promise<void>) {
    const { table, puzzle } = this;
    const run = this.run;
    const from = this.at;
    const to = this.turns.find((t) => t.from >= from && t.side === puzzle.side)!.from;
    this.at = to;
    if (from < to) this.state.value = 'busy';
    await landed;
    for (let i = from; i < to; i++) {
      await this.rest(i === from ? 280 : 200);
      if (run !== this.run) return;
      const falls = table.act(puzzle.line[i]);
      if (i === to - 1) this.state.value = 'ask';
      await falls;
    }
  }

  /** The solver's chances after these actions, and how play would go on from there. */
  private async weigh(actions: number[], ms: number): Promise<{ share: number; line: number[] }> {
    const { start, side } = this.puzzle;
    const e = this.scout;
    const forced: number[] = [];
    enter(e, { start, actions });
    let v = e.view();
    // Where there is no choice the engine has no opinion, so it is asked at the next fork.
    for (let legal = e.actions(); legal.length === 1 && forced.length < 40; legal = e.actions()) {
      forced.push(legal[0]);
      e.apply(legal[0]);
      v = e.view();
    }
    if (v.phase === Phase.Over) return { share: v.winner === DRAW ? 0.5 : +(v.winner === side), line: forced };
    const t = await this.ai.analyse({ start, actions: [...actions, ...forced] }, { ms, signal: this.quit.signal });
    const p = winChance(t.moves[0]?.score ?? 0);
    return { share: v.side === side ? p : 1 - p, line: [...forced, ...t.line] };
  }

  /** A move the book does not have: it may be just as good, or at least a good one. Otherwise the other side shows why not. */
  private async judge(landed: Promise<void>) {
    const { table, puzzle } = this;
    const run = this.run;
    const mine = table.actions;
    let fall: Why['fall'] = null;
    let gain = 0;
    let near = false;
    this.state.value = 'busy';
    table.hands.value = 'none';
    try {
      const worth = await this.worth;
      type Seen = Awaited<ReturnType<Solve['weigh']>>;
      const good = ({ share, line }: Seen) => (puzzle.wins ? share === 1 : share >= worth - slack(worth) && this.gain([...mine, ...line]) >= puzzle.net);
      let seen = await this.weigh(mine, 450);
      if (good(seen)) {
        this.state.value = 'look';
        seen = await this.weigh(mine, 1500);
      }
      await landed;
      if (run !== this.run) return;
      if (good(seen)) {
        this.own.value = true;
        return await this.finish(landed);
      }
      fall = [worth, seen.share];
      gain = this.gain([...mine, ...seen.line]) - this.gain(mine.slice(0, this.at));
      near = seen.share > FINE && !this.turnOf([...mine, ...seen.line], mine.length)?.shapes.length;
      this.state.value = 'busy';
      while (!near && table.view.value.side !== puzzle.side && table.view.value.phase !== Phase.Over) {
        let a = seen.line[table.at.value - mine.length];
        if (!table.options.includes(a)) a = (await this.ai.analyse(table.position, { ms: 120, signal: this.quit.signal })).moves[0].action;
        await this.rest(180);
        if (run !== this.run) return;
        await table.act(a);
        if (run !== this.run) return;
      }
    } catch (e) {
      if (run !== this.run) return hush(e);
      // The engine is out of reach. The book alone still knows that this is not the move.
      await landed;
    }
    if (run !== this.run) return;
    this.why.value = { near, mine: this.turnOf(mine, mine.length - 1)!, theirs: this.turnOf(table.actions, mine.length), fall, gain };
    this.state.value = 'spoil';
    if (!near) {
      this.misses.value++;
      this.note();
      audio.play('wrong');
    }
    await this.rest(1500);
    if (run !== this.run) return;
    this.stray.value = false;
    this.state.value = 'ask';
    table.hands.value = puzzle.side;
    table.rewind(this.at, 0.5);
    this.point();
  }

  /** How many stones more than the other side the solver takes in these actions. */
  private gain(actions: number[]): number {
    return turnsOf(this.scout, this.puzzle.start, actions).reduce((n, t) => n + (t.side === this.puzzle.side ? t.took - t.gave : t.gave - t.took), 0);
  }

  /** The turn that the action at `i` belongs to. */
  private turnOf(actions: number[], i: number): Turn | null {
    return turnsOf(this.scout, this.puzzle.start, actions).find((t) => t.to > i) ?? null;
  }

  private async finish(landed: Promise<void>) {
    const { table, puzzle } = this;
    const run = this.run;
    this.state.value = 'busy';
    this.through.value = false;
    table.hands.value = 'none';
    this.found.value = this.goal;
    this.record();
    await landed;
    if (run !== this.run) return;
    this.state.value = 'solved';
    audio.play('correct');
    // The way a teacher marks what is right: with a red ring.
    const key = [...table.steps.value].reverse().find((s) => s.side === puzzle.side)!;
    table.extra.value = [{ kind: 'red', p: toOf(key.action) }];
    table.refresh();
    if (!this.o.auto || this.stray.value) return;
    await this.rest(1900);
    while (run === this.run && table.at.value < puzzle.line.length) {
      await this.turn(run);
      await this.rest(1300);
    }
    if (run === this.run) this.through.value = true;
  }

  // ---- help ----

  /** Something about the move at hand has been given away, and is marked on the board. */
  get hinting() {
    return this.state.value === 'ask' && !this.stray.value && this.clue.value?.at === this.table.at.value;
  }
  get canHint() {
    return this.state.value === 'ask' && !this.stray.value && !this.table.moving.value && !(this.hinting && this.clue.value!.size === 2);
  }

  /** First which stone it is, then the whole move. */
  hint() {
    if (!this.canHint) return;
    const { at } = this;
    const size = this.clue.value?.at === at || this.table.options.length < 4 ? 2 : 1;
    this.clue.value = { at, size };
    this.help.value = Math.max(this.help.value, size);
    this.why.value = null;
    this.note();
    this.point();
  }

  /** Marks what has been given away about this move, also after it was tried another way. */
  private point() {
    const { table, puzzle } = this;
    const c = this.clue.value;
    if (this.state.value !== 'ask' || c?.at !== this.at) return;
    const a = puzzle.line[c.at];
    let marks: Mark[] = suggestion(a);
    if (c.size === 1 && kindOf(a) === MOVE) marks = [{ kind: 'ring', p: fromOf(a) }];
    else if (c.size === 1) {
      // No stone to point at, only a place: it is one of three.
      const others = table.options.filter((x) => x !== a).sort((x, y) => hash(puzzle.id + x) - hash(puzzle.id + y));
      marks = [a, ...others.slice(0, 2)].map((x) => ({ kind: 'hint', p: toOf(x) }));
    }
    // Among rings around everything that could be taken, nobody would see these.
    if (kindOf(a) === TAKE) table.help.value = false;
    table.extra.value = marks;
    table.refresh();
  }

  /** Gives up. From here on the line can be stepped through. */
  show() {
    this.stop();
    this.state.value = 'shown';
    this.why.value = null;
    this.table.hands.value = 'none';
    // The answer to the last right move may not have been given yet.
    this.at = Math.min(this.at, this.table.at.value);
    this.table.rewind(this.at, this.stray.value ? 0.5 : 0);
    this.stray.value = false;
  }

  /** Once there is nothing left to find: a turn on, or a turn back. */
  async step(by: 1 | -1) {
    const { table, puzzle } = this;
    this.stop();
    this.through.value = false;
    table.stage.time.finish();
    if (this.stray.value) {
      // The solver's own way is on the board. The book's begins where they parted.
      this.stray.value = false;
      table.rewind(this.at);
      if (by < 0) return;
    }
    if (by < 0) {
      this.at = [...this.turns].reverse().find((t) => t.from < table.at.value)?.from ?? 0;
      table.rewind(this.at);
      return;
    }
    if (this.state.value === 'shown' && this.at < puzzle.ask) {
      this.help.value = 3;
      this.note();
    }
    await this.turn(this.run);
  }

  /** Plays the rest of the turn under way, or the next one. */
  private async turn(run: number) {
    const { table, puzzle } = this;
    const to = this.turns.find((t) => t.to > table.at.value)?.to ?? 0;
    while (run === this.run && table.at.value < to) {
      this.at = table.at.value + 1;
      await table.act(puzzle.line[this.at - 1]);
      if (table.at.value < to) await this.rest(200);
    }
    if (run !== this.run || this.at < puzzle.line.length || !puzzle.wins) return;
    table.stage.hop(Array.from(table.board.cells).flatMap((c, p) => (c === puzzle.side + 1 ? [p] : [])));
  }

  /** Back to the start, to be played by hand. */
  again() {
    this.stop();
    if (this.state.value === 'solved') {
      this.before = { tries: 0, help: 0 };
      this.misses.value = this.help.value = 0;
      this.clue.value = null;
    }
    this.at = this.found.value = 0;
    this.own.value = this.stray.value = false;
    this.why.value = null;
    this.state.value = 'ask';
    this.table.hands.value = this.puzzle.side;
    this.table.rewind(0, 0.5);
    this.price();
    this.point();
  }

  // ---- what is remembered ----

  /** Keeps count from the first miss, in case the solver leaves now and comes back another day. */
  private note() {
    const { id } = this.puzzle;
    if (solved.value[id]) return;
    tried.value = { ...tried.value, [id]: { tries: this.tries - 1, help: Math.max(this.before.help, this.help.value) } };
  }

  private record() {
    const { id } = this.puzzle;
    const now: Solved = { tries: this.tries, at: Date.now(), help: Math.max(this.before.help, this.help.value) };
    solved.value = { ...solved.value, [id]: better(solved.value[id], now) };
    const { [id]: _, ...rest } = tried.value;
    tried.value = rest;
    if (this.o.day !== null) carry(this.o.day, id, !!this.o.late);
  }
}

/** A cleaner go replaces the old one, but only after a night, when the answer is no longer fresh. */
export function better(old: Solved | undefined, now: Solved): Solved {
  if (!old) return now;
  const cleaner = (now.help ?? 0) - (old.help ?? 0) || now.tries - old.tries;
  return cleaner < 0 && dayOf(new Date(now.at)) > dayOf(new Date(old.at)) ? now : old;
}

// ---- which puzzle ----

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** An order that has nothing to do with the puzzles themselves, and stays the same. */
const shuffled = (puzzles: Puzzle[]) => [...puzzles].sort((a, b) => hash(a.id) - hash(b.id) || (a.id < b.id ? -1 : 1));

/** The day by the player's own calendar, counted from 1970. */
export const dayOf = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;

/** As in a newspaper, Monday is easy and Sunday is hard. */
const WEEK = [1, 1, 2, 2, 3, 4, 5];

/** Whether the puzzle of the day may be one of this rule set: the small board of the first lessons always, the big one once somebody has been there. */
const met = (rule: string) =>
  rule === 'wufang' ||
  (rule === 'qifang' && (learned.value.line || records.value.some((r) => !r.foreign && r.setup.ruleId === rule) || Object.keys(solved.value).some((id) => id.startsWith(rule))));

/** Which puzzles were solved for which days. */
const solvedFor = (): Record<string, string> => {
  const { last, id, days } = daily.value;
  return { ...(id ? { [last]: id } : {}), ...days };
};

/** The puzzle of a day for whoever sits here. Once solved it stays, whatever they learn after it and whatever a new version brings. */
export function puzzleFor(day: number, all: Puzzle[]): Puzzle {
  const id = solvedFor()[day];
  return all.find((p) => p.id === id) ?? puzzleOf(day, all.filter((p) => met(p.rule)));
}

/** The puzzle of a day, the same for everybody who knows the same rules. None comes back before the others of its level have had their turn. */
export function puzzleOf(day: number, puzzles: Puzzle[]): Puzzle {
  const levels = [...new Set<number>(puzzles.map((p) => p.level))].sort();
  const week = WEEK.map((want) => levels.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a)));
  // 1970 began on a Thursday.
  const weekday = (day + 3) % 7;
  const same = (l: number) => l === week[weekday];
  const pool = shuffled(puzzles.filter((p) => same(p.level)));
  const n = Math.floor((day + 3) / 7) * week.filter(same).length + week.slice(0, weekday).filter(same).length;
  return pool[n % pool.length];
}

/** Days in a row on which the daily puzzle was solved. The chain holds until a whole day has gone by without. */
export const runOn = (day: number) => (daily.value.last >= day - 1 ? daily.value.run : 0);

/** Writes down what was solved for a day. For the run only those count that were solved on their day. */
function carry(day: number, id: string, late: boolean) {
  const { last, run, best } = daily.value;
  const days = { ...solvedFor(), [day]: id };
  const now = runOn(day) + 1;
  daily.value = late || last >= day ? { last, run, best, days } : { last: day, run: now, best: Math.max(now, best), days };
}

/** Where somebody stands between 1 and 5: up with every puzzle solved unaided, down when the move had to be shown. */
export function skill(puzzles: Puzzle[]): number {
  const past = solved.value;
  let at = 1;
  for (const p of puzzles.filter((p) => past[p.id]).sort((a, b) => past[a.id].at - past[b.id].at)) {
    const { tries, help = 0 } = past[p.id];
    if (!help && tries < 3) at = Math.max(at, p.level) + 0.4;
    else if (help > 1) at = Math.min(at, p.level) - 0.4;
    at = Math.min(5, Math.max(1, at));
  }
  return at;
}

/** What to try next: about as hard as this player can take, with the same rules, but another idea. Null when all are solved. */
export function nextFor(puzzles: Puzzle[], rule: string, after?: Puzzle): Puzzle | null {
  const want = skill(puzzles);
  const cost = (p: Puzzle) =>
    2 * Math.abs(p.level - want) +
    (p.level > want ? 0.5 : 0) +
    (p.rule === rule ? 0 : 3) +
    (p.theme === after?.theme ? 0.8 : 0) +
    (tried.value[p.id]?.help === 3 ? 2.5 : 0);
  const open = shuffled(puzzles.filter((p) => !solved.value[p.id] && p !== after));
  return open.length ? open.reduce((a, b) => (cost(b) < cost(a) ? b : a)) : null;
}
