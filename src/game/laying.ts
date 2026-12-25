// A position that somebody lays out by hand. Stones go down and come up wherever a finger says, and no rule is
// asked. Whether a game can go on from there the engine says, and only once somebody wants to.
import { computed, signal } from '@preact/signals';
import { audio } from '../audio';
import type { Ai } from '../engine/ai';
import { decodeView, Phase, type Engine, type Flaw, type Side } from '../engine/engine';
import { presetById, type RuleSpec } from '../engine/rules';
import type { Mark } from '../scene/marks';
import type { BoardState, Stage, StageEvent, StageInput } from '../scene/stage';
import { chance } from './match';
import { replay, type Game } from './notation';
import { choice, draft, type Draft, type Setup } from './store';
import { strewn } from './table';

type Two = [number, number];

const blank = (ruleId: string | null, rule: RuleSpec): Draft => ({ ruleId, rule, cells: Array<number>(rule.cols * rule.rows).fill(0), side: 0, placing: false, gone: null });

/** What is being laid out, or an empty board for the rules played last. */
export const current = computed<Draft>(() => {
  if (draft.value) return draft.value;
  const { ruleId, own } = choice.value;
  const set = presetById(ruleId);
  return blank(set ? ruleId : null, set?.engine ?? own);
});

/** Whether dead stones lie among the others: only while stones are placed, and only where they are not lifted at once. */
export const buries = (d: Draft) => d.placing && d.rule.placeMode === 2;
/** Where stones are lifted at once, the board does not tell how many are still in hand. */
export const lifts = (d: Draft) => d.placing && d.rule.placeMode === 1;

/** The stones on the board. Dead ones are kept in mind while there can be none. */
export const lying = (d: Draft) => (buries(d) ? d.cells : d.cells.map((c) => (c > 2 ? 0 : c)));
/** How many stones of each side are not on the board. */
export function spare(d: Draft): Two {
  const cells = lying(d);
  const left = (s: Side) => Math.max(0, d.rule.hand[s] - cells.filter((c) => c === s + 1 || c === s + 3).length);
  return [left(0), left(1)];
}
/** How many of them each side still has in hand. Unless somebody has said otherwise, both have placed one in turn. */
export function hands(d: Draft): Two {
  const off = spare(d);
  if (!d.placing) return [0, 0];
  if (!lifts(d)) return off;
  const { hand } = d.rule;
  const placed = Math.max(hand[0] - off[0], hand[1] - off[1] + d.side);
  const usual = [hand[0] - placed, hand[1] - placed + d.side];
  const held = (s: Side) => Math.min(off[s], Math.max(0, d.gone ? off[s] - d.gone[s] : usual[s]));
  return [held(0), held(1)];
}

/** Puts it on `e` as the beginning of a game, or says why none can go on from there. */
export function begin(e: Engine, d: Draft): Flaw | null {
  e.setRule(d.rule);
  return e.lay(lying(d), hands(d), d.side);
}

const TWO: Setup['seats'] = [{ kind: 'human' }, { kind: 'human' }];
/** A game in which nothing has been played yet. */
export const unplayed = ({ ruleId, rule }: Pick<Setup, 'ruleId' | 'rule'>, start: ArrayLike<number>): Game => ({
  setup: { ruleId, rule, seats: TWO, clock: null },
  start: Array.from(start),
  actions: [],
  result: { winner: 2, how: 'open' },
  date: 0,
});
/** A position to change, wherever it came from. */
export function draftOf({ ruleId, rule }: Pick<Setup, 'ruleId' | 'rule'>, saved: Uint8Array, seen?: BoardState): Draft {
  const v = decodeView(saved);
  const { cells, lost } = seen ?? strewn(rule, v);
  const placing = v.phase === Phase.Place;
  return { ruleId, rule, cells: Array.from(cells), side: v.side, placing, gone: placing && rule.placeMode === 1 ? [...lost] : null };
}
/** Changes the position as a whole. Returns how to have the stones back that were laid out before, if they are not there any more. */
export function change(d: Partial<Draft>): (() => void) | null {
  const before = draft.value;
  draft.value = { ...current.value, ...d };
  return before?.cells.some(Boolean) && `${before.cells}` !== `${draft.value.cells}` ? () => (draft.value = before) : null;
}
/** Other rules. On a board of the same size the stones stay where they are. */
export function play(ruleId: string | null, rule: RuleSpec) {
  const { cols, rows } = current.value.rule;
  return change({ ruleId, rule, ...((rule.cols !== cols || rule.rows !== rows) && { cells: blank(null, rule).cells, gone: null }) });
}
export const clear = () => change({ cells: blank(null, current.value.rule).cells, gone: null });

/** So many moves that leave no choice are looked past. */
const FORCED = 12;
/** What the machine makes of a position: the chance of the first player, and what it would play. */
export async function appraise(e: Engine, ai: Ai, g: Game, o: { ms: number; signal: AbortSignal }): Promise<{ first: number; action: number }> {
  await ai.setRule(g.setup.rule);
  const start = Uint8Array.from(g.start!);
  const actions: number[] = [];
  for (;;) {
    replay(e, { ...g, actions });
    const v = e.view();
    if (v.phase === Phase.Over) return { first: v.winner === 2 ? 0.5 : 1 - v.winner, action: actions[0] };
    const t = await ai.analyse({ start, actions }, o);
    // With only one way to go on the engine does not weigh the game. The next position tells.
    if (t.moves.length > 1 || actions.length === FORCED) return { first: chance(t, v.side), action: actions[0] ?? t.moves[0].action };
    actions.push(t.moves[0].action);
  }
}

/** What the next press does: put down a stone of this side or a dead one, or take one away. */
export type Tool = Side | 'dead' | 'away';
/** What a press on a point comes to. `wake`: a dead stone is a live one again. `out`: this side has no stone left. */
type Deed = { t: 'put'; side: Side; dead: boolean } | { t: 'bury' | 'wake' | 'away' | 'nothing' } | { t: 'out'; side: Side };

function deedAt(d: Draft, tool: Tool, p: number): Deed {
  const c = lying(d)[p];
  if (tool === 'away') return { t: c ? 'away' : 'nothing' };
  if (tool === 'dead' ? c > 2 : c === tool + 1) return { t: 'away' };
  if (tool === 'dead' ? c : c === tool + 3) return { t: tool === 'dead' ? 'bury' : 'wake' };
  const off = spare(d);
  // A dead stone counts for whoever would have placed too few without it.
  const side = tool !== 'dead' ? tool : off[0] - off[1] > d.rule.hand[0] - d.rule.hand[1] - d.side ? 0 : 1;
  return off[side] ? { t: 'put', side, dead: tool === 'dead' } : { t: 'out', side };
}

/** Whether one of these points lies at most a step from the other, corners included. */
const beside = (p: number, q: number, cols: number) => Math.abs((p % cols) - (q % cols)) < 2 && Math.abs(Math.floor(p / cols) - Math.floor(q / cols)) < 2;

/** The board on the ground while a position is laid out on it: it takes the place of the table. */
export class Laying implements StageInput {
  private chosen = signal<Tool>(0);
  /** Dead stones are put down only where there can be any. */
  readonly tool = computed<Tool>(() => (this.chosen.value === 'dead' && !buries(current.value) ? 0 : this.chosen.value));
  /** the side whose stones were asked for in vain */
  readonly out = signal<Side | null>(null);
  /** Where lines are close together a tap only aims: what it would do is shown at this point until another tap means it. */
  readonly aimed = signal<number | null>(null);
  /** and that is what it would do */
  readonly wish = computed(() => (this.aimed.value === null ? null : deedAt(current.value, this.tool.value, this.aimed.value).t));
  readonly cursor = signal<number | null>(null);
  /** the last point where something changed, for those who cannot see it */
  readonly last = signal<number | null>(null);
  private lit = -1;
  private by: 'mouse' | 'finger' | 'keys' = 'mouse';
  private pressed = false;
  /** Under a mouse that has just done something nothing is offered before it has been elsewhere. */
  private done: number | null = null;
  /** where a stone is on its way to: a hand that trembles presses twice, and means it once */
  private falling: number | null = null;
  /** what the stones on the ground say */
  private shown: Draft | null = null;

  constructor(private stage: Stage) {}

  get rule() {
    return current.value.rule;
  }
  /** While stones are laid out, those that are not on the board all lie in the heap that they are taken from. */
  get board(): BoardState {
    return { cells: lying(current.value), hand: spare(current.value), lost: [0, 0] };
  }

  /** Whether the stones on the ground lie as they should. Another window may have moved them, or a way back. */
  get stands() {
    return this.shown === current.value;
  }
  /** Puts everything where it is remembered to lie. */
  draw(seconds: number) {
    const { cols, rows } = this.rule;
    const was = this.shown?.rule;
    if (was?.cols !== cols || was.rows !== rows) {
      // On another board the same number is another point.
      this.lit = -1;
      this.done = this.cursor.value = null;
    } else if (this.aimed.value !== null) this.lit = -1;
    this.shown = current.value;
    this.falling = null;
    this.out.value = null;
    this.wait(null);
    this.stage.arrange(this.board, seconds);
    // A hand over the board has its stone again.
    if (this.lit < 0) this.refresh();
    else this.aim(this.lit);
  }

  // ---- what is asked beside the board ----

  pick(tool: Tool) {
    this.letGo();
    this.chosen.value = tool;
    this.out.value = null;
  }
  turn(side: Side) {
    this.note({ side });
  }
  /** `side` still has `n` stones in hand. The rest of them are gone. */
  hold(side: Side, n: number) {
    const [off, now] = [spare(current.value), hands(current.value)];
    now[side] = n;
    this.note({ gone: [off[0] - now[0], off[1] - now[1]] });
  }
  /** Something that makes no difference on the ground, or is acted out there as it is said. */
  private note(d: Partial<Draft>) {
    // Said beforehand: whoever watches the position asks at once whether everything has to be laid out anew.
    this.shown = { ...current.value, ...d };
    draft.value = this.shown;
  }

  // ---- hands on the board ----

  hover(p: number) {
    this.by = 'mouse';
    this.wait(null);
    this.aim(p);
  }
  press(p: number, touch = false) {
    this.by = touch ? 'finger' : 'mouse';
    this.pressed = true;
    this.out.value = null;
    this.aim(p);
  }
  drag(p: number) {
    if (this.pressed) this.aim(p);
  }
  release(p: number, sure = true) {
    if (!this.pressed) return false;
    this.pressed = false;
    const aimed = this.aimed.value;
    // Close to what waits for another tap that is what is meant, rather than something the tool is not for.
    if (aimed !== null && beside(p, aimed, this.rule.cols) && !this.pull(p)) p = aimed;
    if (p >= 0 && p !== this.falling) {
      if (!sure && p !== aimed && this.mistakable(p)) {
        this.wait(p);
        this.aim(p);
        return true;
      }
      this.wait(null);
      this.tap(p);
      this.done = p;
    }
    this.wait(null);
    this.rest();
    return false;
  }
  cancel(back = false) {
    this.pressed = false;
    // With `back`, two fingers have come closer to the board. What hangs over it hangs on.
    if (back && this.aimed.value !== null) return this.aim(this.aimed.value);
    this.wait(null);
    this.rest();
  }
  /** The hand opens. A finger is gone then, and a mouse is still where it was. */
  private rest() {
    if (this.by === 'finger') {
      this.lit = -1;
      this.done = null;
    }
    this.stage.putBack();
    this.refresh();
  }

  /**
   * A stone is put down on an empty point, or its own kind is taken away again, but hardly ever is it meant for the place
   * of one of the other side. What is done with stones is done where one lies.
   */
  pull(p: number) {
    // Another tap most likely means what waits for it, and yet has to be able to mean the point beside it.
    if (p === this.aimed.value) return 1.65;
    const [tool, c] = [this.tool.value, lying(current.value)[p]];
    return (typeof tool === 'number' ? !c || (c - 1) % 2 === tool : c) ? 1 : 0;
  }
  /** A tap here may well have meant a point beside it, if there is something to do there as well. */
  private mistakable(p: number) {
    const { cols } = this.rule;
    const does = (q: number) => !['nothing', 'out'].includes(deedAt(current.value, this.tool.value, q).t);
    return does(p) && lying(current.value).some((_, q) => q !== p && beside(p, q, cols) && does(q));
  }
  private wait(p: number | null) {
    if (p === this.aimed.value) return;
    this.aimed.value = p;
    this.stage.aim(p);
  }
  /** What was aimed at is not meant after all. */
  letGo() {
    if (this.aimed.value !== null) this.drop();
  }
  /** Somebody else has the board from here on. */
  leave() {
    this.falling = null;
    this.drop();
  }
  private drop() {
    this.wait(null);
    this.lit = -1;
    this.stage.putBack();
    this.refresh();
  }
  /** Another way to mean it: by pressing the words that say so, or by being done with it all. */
  mean() {
    const p = this.aimed.value;
    if (p === null) return;
    this.wait(null);
    this.tap(p);
    this.rest();
  }

  private deed(p: number): Deed | null {
    return p < 0 || p === this.done || p === this.falling ? null : deedAt(current.value, this.tool.value, p);
  }
  /** Shows what a press here would do: the stone in question is in the hand already. */
  private aim(p: number) {
    this.lit = p;
    if (p !== this.done) this.done = null;
    const { stage } = this;
    const deed = this.deed(p);
    const tool = this.tool.value;
    const side = deed?.t === 'put' ? deed.side : p < 0 && stage.near && typeof tool === 'number' && spare(current.value)[tool] ? tool : null;
    if (deed?.t === 'away') stage.carry({ point: p }, 'rise');
    else if (side !== null) stage.carry({ side }, this.by === 'keys' || this.aimed.value === p ? { above: p } : { snap: deed ? p : null });
    else stage.putBack();
    this.refresh();
  }

  private tap(p: number) {
    const d = current.value;
    const { stage } = this;
    const deed = deedAt(d, this.tool.value, p);
    if (deed.t === 'nothing' || deed.t === 'out') {
      this.out.value = deed.t === 'out' ? deed.side : null;
      return stage.refuse(p);
    }
    const cells = [...lying(d)];
    const was = cells[p];
    cells[p] = deed.t === 'away' ? 0 : deed.t === 'put' ? deed.side + (deed.dead ? 3 : 1) : was + (deed.t === 'bury' ? 2 : -2);
    this.note({ cells });
    this.last.value = p;
    if (deed.t === 'bury' || deed.t === 'wake') return void stage.play([{ t: deed.t, at: p }]);
    const events: StageEvent[] = was ? [{ t: 'back', at: [p] }] : [];
    if (deed.t === 'put') {
      this.falling = p;
      events.push({ t: 'place', side: deed.side, to: p });
      if (deed.dead) events.push({ t: 'bury', at: p });
    }
    void stage.play(events).then(() => {
      if (this.falling !== p) return;
      this.falling = null;
      this.refresh();
    });
  }

  /** The arrow keys go from point to point. The keys that press are up to whatever has the focus. */
  key(k: 'up' | 'down' | 'left' | 'right' | 'act' | 'cancel') {
    if (k === 'act' || k === 'cancel') return false;
    const { cols, rows } = this.rule;
    const at = this.cursor.value;
    this.by = 'keys';
    this.wait(null);
    if (at === null) this.cursor.value = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
    else {
      const c = (at % cols) + (k === 'left' ? -1 : k === 'right' ? 1 : 0);
      const r = Math.floor(at / cols) + (k === 'up' ? -1 : k === 'down' ? 1 : 0);
      if (c >= 0 && r >= 0 && c < cols && r < rows) {
        this.cursor.value = r * cols + c;
        audio.play('hover');
      }
    }
    this.aim(this.cursor.value!);
    return true;
  }

  refresh() {
    // Whoever walks on past the board has put down what was in the hand.
    if (this.by === 'keys' && this.cursor.value === null && this.lit >= 0) {
      this.lit = -1;
      this.stage.putBack();
    }
    const marks: Mark[] = [];
    // Dead is only one that lies.
    lying(current.value).forEach((c, p) => c > 2 && p !== this.falling && marks.push({ kind: 'cross', p }));
    const deed = this.deed(this.lit);
    if (deed?.t === 'put' || deed?.t === 'wake') marks.push({ kind: this.by === 'finger' ? 'aim' : 'land', p: this.lit });
    else if (deed?.t === 'away' || deed?.t === 'bury') marks.push({ kind: 'red', p: this.lit });
    if (this.cursor.value !== null) marks.push({ kind: 'cursor', p: this.cursor.value });
    this.stage.mark(marks);
  }
}
