// What speaks for a move, as somebody at the edge of the board would put it. The engine has reasons of its
// own, which nobody can read. Said here is only what anybody can check on the board.
import { kindOf, Phase, TAKE, toOf, type Effect, type Engine, type Side } from '../engine/engine';

export type Why =
  /** it completes a shape, and so many stones may be taken for it at once, or none yet if it is only noted for later */
  | { t: 'makes'; effect: Effect; takes: number }
  /** the enemy could have completed one next, and now cannot: on the point of this stone, or at all if it takes one of his */
  | { t: 'blocks' }
  /** a shape can be completed next, whatever the enemy does */
  | { t: 'sure' }
  /** a shape can be completed next, unless the enemy sees to it */
  | { t: 'soon' };

/** Looks around from the position on `e`, and leaves it there. */
export function why(e: Engine, action: number): Why | null {
  const here = e.save();
  try {
    return look(e, here, action);
  } finally {
    e.load(here);
  }
}

/** The points where the side to move could complete something that counts. */
const goals = (e: Engine) => new Set(e.actions().filter((a) => kindOf(a) !== TAKE && e.gain(a) > 0).map(toOf));
/** The same for either side, as if it were its turn in the position `from`. */
function chances(e: Engine, from: Uint8Array, who: Side) {
  const b = from.slice();
  b[0] = who;
  b[2] = 0;
  e.load(b);
  const { phase, hand } = e.view();
  // Whoever has put down his last stone completes nothing before the moving begins.
  return phase === Phase.Place && !hand[who] ? new Set<number>() : goals(e);
}

function look(e: Engine, here: Uint8Array, action: number): Why | null {
  const { side, phase, yielding, owed } = e.view();
  // Where both sides lift a stone in turn the reason is always the same, and the prompt gives it.
  if (yielding || phase === Phase.Press) return null;
  const foe = (1 - side) as Side;
  const threats = chances(e, here, foe);
  const had = chances(e, here, side);

  e.load(here);
  const effect = e.apply(action)!;
  const v = e.view();
  if (kindOf(action) !== TAKE && effect.gain) {
    // What is pending may also be a stone of one's own, for an enemy who cannot move. And where no enemy stone may be
    // taken, the shape is in vain and speaks for nothing.
    const takes = v.side === side && !v.yielding ? v.pending : 0;
    if (takes || v.owed[side] > owed[side]) return { t: 'makes', effect, takes };
  }
  // The last stone before something else begins, or one of several that are taken at once.
  if (v.side !== foe || v.phase !== phase || v.pending) return null;
  const there = e.save();
  const left = chances(e, there, foe);
  // A stone that is put down or moved stands where he needed one. A stone that is taken has to leave him nothing.
  if (kindOf(action) === TAKE ? threats.size && !left.size : threats.has(toOf(action))) return { t: 'blocks' };
  if (![...chances(e, there, side)].some((p) => !had.has(p))) return null;

  e.load(there);
  const holds = (reply: number) => {
    e.load(there);
    e.apply(reply);
    const w = e.view();
    return w.side === side && w.phase === phase && !w.pending && goals(e).size > 0;
  };
  return { t: !left.size && e.actions().every(holds) ? 'sure' : 'soon' };
}
