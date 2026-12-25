// Plays the lessons of src/content/lessons.ts on the table, and sits beside the first real game.
import { effect, signal } from '@preact/signals';
import { audio } from '../audio';
import { MEANWHILE, MY_TURN, type Remark } from '../content/lessons';
import { at, fromOf, kindOf, makePosition, mkMove, MOVE, Phase, PLACE, TAKE, toOf, type Effect, type Engine, type Refusal, type Side } from '../engine/engine';
import { enter } from '../engine/levels';
import { presetById, type RuleSpec } from '../engine/rules';
import type { Position } from '../engine/worker';
import type { Text } from '../i18n';
import type { Mark } from '../scene/marks';
import type { StageEvent } from '../scene/stage';
import { notate } from '../ui/words';
import { suggestion, type Match } from './match';
import type { Step, Table } from './table';

/** Something he says: a short line, and one below it that explains. */
export interface Line {
  big: Text;
  small: Text;
}

/**
 * One thing to do, with the words that ask for it. Moves are written as in the records: c3 places a
 * stone, b2-b5 moves one, xd4 takes one. Of several joined by | any will do, or the first that is legal.
 */
export interface Task extends Line {
  /** A board to begin on, as rows from the far side with a for yours and b for his, or the moves that led to it. */
  lay?: string;
  /** what he does before it is your turn */
  first?: string | ((p: Probe) => string);
  /** said while he does it, or while the board is laid */
  aside?: Line;
  /** what leads on; without it, whatever the rules allow */
  want?: string | ((p: Probe) => string | number[]);
  /** pointed out before anybody asks */
  show?: boolean;
  /** a shape he speaks of, shown with a thread around it */
  tie?: string;
  /** said when something else is played, which is taken back */
  not?: Line | ((move: string) => Line);
  /** said when the rules forbid something, where the common words are not enough */
  why?: Partial<Record<Refusal | 'missed', Line>>;
}

/** What the list shows of a lesson. */
export interface Card {
  id: string;
  rule: string;
  title: Text;
  about: Text;
  /** a board in rows, as in a task */
  picture: string;
  /** shapes with a thread around them */
  ties: string[];
  /** a move that is drawn as a line */
  way?: string;
}
export interface Plan extends Card {
  tasks: Task[];
  /** what to take home */
  done: Line;
}

// ---- notation ----

const pointAt = (s: string, r: RuleSpec) => (r.rows - +s[1]) * r.cols + s.charCodeAt(0) - 97;
export const readPoints = (s: string, r: RuleSpec) => s.split(' ').map((w) => pointAt(w, r));

/** Moves in the notation of the records, set apart by spaces or by |. */
export const readMoves = (s: string, r: RuleSpec) =>
  s
    .split(/[ |]+/)
    .filter(Boolean)
    .map((w) => (w[0] === 'x' ? TAKE | at(pointAt(w.slice(1), r)) : w[2] === '-' ? mkMove(pointAt(w, r), pointAt(w.slice(3), r)) : PLACE | at(pointAt(w, r))));

/** A board drawn in rows. Stones that are not on it are still in the hands, or were taken long ago. */
export function readBoard(rows: string, rule: RuleSpec, phase: Phase.Place | Phase.Move): { start: Uint8Array; lost: [number, number] } {
  const cells = [...rows.replaceAll('/', '')].map((c) => '.ab'.indexOf(c));
  const [a, b] = rule.hand.map((n, side) => n - cells.filter((c) => c === side + 1).length);
  const placing = phase === Phase.Place;
  return {
    start: makePosition(cells, { phase, hand: placing ? [a, b] : [0, 0], placed: placing ? cells.filter(Boolean).length : cells.length }),
    lost: placing ? [0, 0] : [a, b],
  };
}

// ---- looking ahead ----

/** Answers questions about a position, on an engine that nothing else is using at the moment. */
export class Probe {
  /** every move that led here, as written in the records */
  played: string[] = [];

  constructor(private e: Engine) {}

  at(rule: RuleSpec, p: Position) {
    this.e.setRule(rule);
    enter(this.e, p);
    this.played = p.actions.map((a) => notate([a], rule));
    return this;
  }

  /** Plays `a`, asks, and puts everything back. */
  private after<T>(a: number, ask: (effect: Effect) => T): T {
    const here = this.e.save();
    const answer = ask(this.e.apply(a)!);
    this.e.load(here);
    return answer;
  }

  /** Moves that take something at once. */
  gains() {
    return this.e.actions().filter((a) => this.e.gain(a) > 0);
  }
  /** Asks as if it were the other side's turn, and puts everything back. */
  private across<T>(ask: () => T): T {
    const here = this.e.save();
    const { cells, side, phase, hand, placed } = this.e.view();
    this.e.load(makePosition(cells, { side: (1 - side) as Side, phase, hand, placed }));
    const answer = ask();
    this.e.load(here);
    return answer;
  }
  /** Moves the other side would take something with, if it were their turn. */
  threats() {
    return this.across(() => this.gains());
  }
  /** The stones they would do it with, apart from the one that is moved or placed. */
  threatening() {
    return this.across(() => this.gains().flatMap((a) => this.partners(a)));
  }
  /** Moves that leave the other side nothing to take with. */
  parries() {
    return this.e.actions().filter((a) => this.after(a, ({ gain }) => gain > 0 || !this.gains().length));
  }
  /** Quiet moves after which you take something next time, whatever the answer is. */
  sure() {
    return this.e.actions().filter((a) =>
      this.after(a, ({ gain }) => {
        const answers = this.e.actions();
        return !gain && answers.length > 0 && answers.every((b) => this.after(b, (his) => !his.gain && this.gains().length > 0));
      }),
    );
  }
  /** Of those, the ones that open a shape which stands already. */
  reopenings() {
    const standing = this.e.formed(this.e.view().side);
    return this.sure().filter((a) => standing.includes(fromOf(a)));
  }
  /** The stones that would make a shape together with `a`. */
  partners(a: number) {
    return this.after(a, ({ formed }) => formed.filter((p) => p !== toOf(a)));
  }
}

// ---- a lesson ----

/** Where a lesson stands, as JSON: the task in hand, and what lay on the table before each one so far. */
export interface Place {
  at: number;
  before: { start: number[] | null; actions: number[]; lost: [number, number] | null }[];
}

/** ms that a move made too early is still meant when it is asked for */
const EAGER = 2500;

/** One lesson at the table: he makes his moves, asks for yours, and has a word for whatever else you try. */
export class Lesson {
  /** the task in hand, or the number of tasks when all are done */
  readonly at = signal(0);
  readonly done = signal(false);
  /** the board waits for you */
  readonly asking = signal(false);
  /** a game has ended in the middle of the lesson, and this clears the board for what comes next */
  readonly onward = signal<(() => void) | null>(null);
  readonly said = signal<Line>(MEANWHILE);
  /** about what you have just tried */
  readonly word = signal<Line | null>(null);

  readonly rule: RuleSpec;
  private probe: Probe;
  private run = 0;
  private wants: number[] = [];
  private answer: (a: number) => void = () => {};
  /** what a quick pupil did before being asked, and when */
  private eager: { a: number; at: number } | null = null;
  /** what lay on the table before each task, and the stones that had been taken long before */
  private before: (Position & { lost?: [number, number] })[] = [];
  private lost?: [number, number];

  constructor(
    readonly table: Table,
    readonly plan: Plan,
    desk: Engine,
  ) {
    this.rule = presetById(plan.rule)!.engine;
    this.probe = new Probe(desk);
  }

  get task(): Task | undefined {
    return this.plan.tasks[this.at.value];
  }

  private look() {
    return this.probe.at(this.rule, this.table.position);
  }

  get place(): Place {
    return { at: this.at.value, before: this.before.map(({ start, actions, lost }) => ({ start: start && [...start], actions, lost: lost ?? null })) };
  }
  /** Goes on where the lesson stood another time. */
  resume({ at, before }: Place) {
    this.before = before.map(({ start, actions, lost }) => ({ start: start && Uint8Array.from(start), actions, lost: lost ?? undefined }));
    return this.go(at);
  }

  /** Plays on from one of the tasks. */
  async go(from = 0) {
    const run = ++this.run;
    const left = () => run !== this.run;
    const { table, plan } = this;
    const { time } = table.stage;
    this.done.value = this.asking.value = false;
    this.onward.value = this.eager = null;
    table.onChoose = (a) => this.choose(a);
    const { lay, aside } = plan.tasks[from];
    const was = this.before[from];
    // It goes on from the last board, or has a word to say about it.
    if (was && (lay === undefined || (aside && lay.includes('/')))) {
      table.hands.value = 'none';
      this.lost = was.lost;
      table.open(this.rule, { ...was, seconds: 0.4 });
    }

    for (let i = from; i < plan.tasks.length; i++) {
      const task = plan.tasks[i];
      this.before[i] = { ...table.position, lost: this.lost };
      this.at.value = i;
      await this.lay(task, left);
      if (left()) return;
      if (task.first !== undefined) {
        this.said.value = task.aside ?? MY_TURN;
        // A word that explains something is read before anything moves.
        if (task.lay === undefined && task.aside?.small.zh) await this.pressOn(left);
        if (left()) return;
        await this.play(typeof task.first === 'string' ? task.first : task.first(this.look()), left);
        if (left()) return;
      }

      const { want } = task;
      const wanted = typeof want === 'function' ? want(this.look()) : want;
      this.wants = typeof wanted === 'string' ? readMoves(wanted, this.rule).filter((a) => table.options.includes(a)) : (wanted ?? table.options);
      this.said.value = task;
      // After a step back nothing may have been laid or played, and your hands are still off the board.
      table.hands.value = 0;
      this.asking.value = true;
      // The page that was here before may have locked the table on its way out.
      table.frozen = false;
      if (task.show) this.show();
      if (task.tie) this.tie([readPoints(task.tie, this.rule)]);
      const a = await new Promise<number>((done) => {
        this.answer = done;
        const { eager } = this;
        this.eager = null;
        if (eager && performance.now() - eager.at < EAGER && table.options.includes(eager.a)) this.choose(eager.a);
      });
      if (task.tie) table.stage.untie();
      await table.act(a);
      if (!left() && !table.view.value.pending) await time.wait(0.3);
      if (left()) return;
    }
    await time.wait(0.5);
    if (left()) return;
    this.at.value = plan.tasks.length;
    this.said.value = plan.done;
    this.done.value = true;
    this.enjoy();
  }

  /** Waits until what he said has been read. */
  private async pressOn(left: () => boolean) {
    await new Promise<void>((on) => (this.onward.value = on));
    if (!left()) this.onward.value = null;
  }

  private async lay({ lay, first, aside }: Task, left: () => boolean) {
    const { table, rule } = this;
    const { time } = table.stage;
    if (lay === undefined) return;
    if (lay.includes('/')) {
      // A word about the last board, before it is swept away.
      if (aside) {
        this.said.value = aside;
        this.enjoy();
        await this.pressOn(left);
        if (left()) return;
      }
      const { start, lost } = readBoard(lay, rule, Phase.Move);
      this.lost = lost;
      table.hands.value = 0;
      table.open(rule, { start, lost, seconds: 0.8 });
      return time.wait(0.8);
    }
    this.lost = undefined;
    table.hands.value = lay ? 'none' : 0;
    table.open(rule, { seconds: 0.5 });
    if (!lay) return;
    this.said.value = (first === undefined && aside) || MEANWHILE;
    await time.wait(0.5);
    if (!left()) await this.play(lay, left);
    if (first !== undefined) await time.wait(0.4);
  }

  /** Moves that play themselves. A long row of them does not wait for every stone to land. */
  private async play(script: string, left: () => boolean) {
    const { table, rule } = this;
    const turns = script.split(' ');
    const pace = turns.length > 4 && Math.min(0.28, 2.8 / turns.length);
    for (const [i, turn] of turns.entries()) {
      if (left()) return;
      const last = i === turns.length - 1;
      const landed = table.act(readMoves(turn, rule).find((a) => table.options.includes(a))!);
      // Your next stone comes to your hand as soon as the last one lies still.
      table.hands.value = last ? 0 : 'none';
      await (last || !pace ? landed : table.stage.time.wait(pace));
    }
  }

  private choose(a: number) {
    const { table, task } = this;
    if (!this.asking.value) {
      if (task) this.eager = { a, at: performance.now() };
      else table.stage.putBack();
      return;
    }
    if (this.wants.includes(a)) {
      this.asking.value = false;
      this.word.value = null;
      return this.answer(a);
    }
    table.stage.putBack();
    table.stage.refuse(toOf(a));
    const not = task?.not;
    this.word.value = (typeof not === 'function' ? not(notate([a], this.rule)) : not) ?? null;
    this.show();
  }

  /** Points out what leads on. */
  show() {
    const { table, wants } = this;
    if (!this.asking.value) return;
    // Of many moves one is enough. Of points and stones to choose from, all are shown.
    table.extra.value = kindOf(wants[0]) === MOVE ? suggestion(wants[0]) : wants.map((a): Mark => ({ kind: 'hint', p: toOf(a) }));
    table.refresh();
  }

  /** Back to the task before this one. */
  back() {
    this.word.value = null;
    void this.go(Math.max(0, this.at.value - 1));
  }

  private tie(shapes: number[][]) {
    void this.table.stage.play(shapes.map((cells): StageEvent => ({ t: 'form', cells, by: cells[0], big: cells.length > 4 })));
  }

  /** The shapes you have made are tied once more, and stay so. If you have won, your stones hop. */
  private enjoy() {
    const { stage, board, view } = this.table;
    const mine = (p: number) => board.cells[p] === 1;
    const made = this.table.history().flatMap((s) => s.effect.shapes.map((x) => x.cells));
    this.tie([...new Map(made.filter((cells) => cells.every(mine)).map((cells) => [cells.join(), cells])).values()]);
    if (view.value.phase !== Phase.Over) return;
    stage.hop(Array.from(board.cells, (_, p) => p).filter(mine));
    audio.play('win');
  }

  stop() {
    this.run++;
    this.asking.value = false;
    this.onward.value = null;
  }
}

// ---- beside a real game ----

/** How many times he stops you in one game. After that you learn by losing stones. */
const PATIENCE = 3;

/** Looks over your shoulder in your first game, and speaks up when it matters. */
export class Coach {
  readonly said = signal<Remark | null>(null);
  /** he has stopped the game to ask whether you want your move back */
  readonly asking = signal(false);
  private told = new Set<Remark>();
  private slips = 0;
  /** you have left the child a square */
  private open = false;
  /** how many actions he has seen */
  private seen: number;
  /** what he pointed at when he stopped you */
  private danger: Mark[] = [];
  private probe: Probe;
  private quit: () => void;

  constructor(
    readonly match: Match,
    desk: Engine,
  ) {
    this.probe = new Probe(desk);
    const { table } = match;
    this.seen = table.at.value;
    if (!this.seen) this.said.value = 'begin';
    this.quit = effect(() => {
      table.at.value;
      table.moving.value;
      // The table has more to put in order before anybody can look at it.
      queueMicrotask(() => this.look());
    });
  }

  private at(actions: number[]) {
    return this.probe.at(this.match.setup.rule, { start: null, actions });
  }

  private look() {
    const { table } = this.match;
    const [n, s] = [table.at.value, table.last.value];
    // What the child did is spoken of once everybody can see it.
    if (n === this.seen || (s?.side === 1 && table.moving.value)) return;
    const forward = n > this.seen;
    this.seen = n;
    // What he said was about a move that has been taken back, or about the end.
    if (!forward || !s || s.view.phase === Phase.Over) this.said.value = null;
    else if (s.side === 0) this.afterYou(s);
    else this.afterHim(s);
  }

  private afterYou({ action, effect: { gain }, view: { side, phase, stones } }: Step) {
    const { actions, options } = this.match.table;
    this.said.value = null;
    if (gain && !this.told.has('square')) {
      this.told.add('square');
      // Three that are about to close come first, if they may be taken. Where some of his are safe, the common words say which.
      const three = this.at(actions).threatening();
      if (options.some((a) => three.includes(toOf(a)))) this.said.value = 'square';
      else if (options.length === stones[1]) this.said.value = 'first';
    }
    if (side === 0 || phase === Phase.Press) return;
    const [feared] = this.at(actions).gains();
    this.open = feared !== undefined;
    if (!this.open || kindOf(action) === TAKE || this.slips === PATIENCE) return;
    const partners = this.probe.partners(feared);
    // Nobody is blamed for what could not be helped.
    if (!this.at(actions.slice(0, -1)).parries().length) return;
    this.slips++;
    this.match.paused.value = true;
    this.asking.value = true;
    this.said.value = 'slip';
    this.danger = [...partners.map((p): Mark => ({ kind: 'red', p })), ...suggestion(feared)];
    this.point(this.danger);
  }

  private afterHim({ action, effect: { gain }, view: { side, phase, again, pending, stones } }: Step) {
    const missed = this.open && !gain;
    this.open = false;
    if (gain) {
      // Two at once are no small matter, and the common words count them.
      if (pending !== 1 || !this.once('his')) this.said.value = null;
      return;
    }
    if (side === 1) return;
    if (phase === Phase.Press) {
      if (!this.once(again ? 'blocked' : 'press')) this.said.value = null;
      return;
    }
    if (pending) return;
    // What he said when the child took a stone still holds.
    if (kindOf(action) === TAKE && this.said.value) return;
    this.said.value = null;
    if (missed && this.once('lucky')) return;

    const p = this.at(this.match.table.actions);
    const chance = p.gains().length > 0;
    if (phase === Phase.Place) {
      if (chance && !this.told.has('square')) this.once('chance');
    } else if (stones[1] !== this.match.setup.rule.loseBelow || !this.once('few')) {
      if (chance) this.once('slide');
      else if (!this.once('move') && p.reopenings().length) this.once('open');
    }
  }

  /** Says something, unless it has been said before. */
  private once(r: Remark) {
    if (this.told.has(r)) return false;
    this.told.add(r);
    this.said.value = r;
    return true;
  }
  private point(marks: Mark[]) {
    this.match.table.extra.value = marks;
    this.match.table.refresh();
  }

  /** You want your move back. */
  undo() {
    this.asking.value = this.open = false;
    this.match.undo();
    this.match.paused.value = false;
    this.seen = this.match.table.at.value;
    this.said.value = 'again';
    this.point(this.danger);
  }
  /** You leave it as it is. */
  leave() {
    this.asking.value = false;
    this.said.value = null;
    this.point([]);
    this.match.paused.value = false;
  }

  stop() {
    this.quit();
  }
}
