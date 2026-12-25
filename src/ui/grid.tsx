import { useEffect, useRef } from 'preact/hooks';
import { capital, madeText } from '../content/say';
import { fromOf, kindOf, MOVE, TAKE, toOf, type Side } from '../engine/engine';
import { turnsOf } from '../game/notation';
import type { Table } from '../game/table';
import { settings } from '../game/store';
import { joint, L, tr } from '../i18n';
import { byKey } from './keys';
import { called, num, PIECES, pointName, sideOf, twoHere, type Told } from './words';

const stoneName = (side: Side) => tr(PIECES[settings.value.pieces][side]);

/** A board that can be walked over: the table, or one where a position is laid out by hand. */
type Ground = Pick<Table, 'rule' | 'board' | 'cursor' | 'key' | 'press' | 'release' | 'refresh'> & Partial<Pick<Table, 'view' | 'picked' | 'options' | 'hands'>>;

/** What a point holds, in words. */
function describe(t: Ground, p: number) {
  const c = t.board.cells[p];
  const what = !c ? L('空', 'empty') : c > 2 ? L('死{pieces}', 'dead {pieces}', { pieces: stoneName((c - 3) as Side) }) : stoneName((c - 1) as Side);
  const from = t.picked?.value ?? null;
  const can = t.options?.some((a) => (kindOf(a) !== MOVE ? toOf(a) === p : from === null ? fromOf(a) === p : fromOf(a) === from && toOf(a) === p));
  return `${pointName(p, t.rule)} ${what}${can && t.hands?.value !== 'none' ? joint('，', ', ') + L('可选', 'available') : ''}`;
}

/**
 * The board for the keyboard and for screen readers: invisible, but every point is a
 * real button. Moving the focus moves a cursor drawn on the ground.
 */
export function BoardGrid({ table: t }: { table: Ground }) {
  const box = useRef<HTMLDivElement>(null);
  const { cols, rows } = t.rule;
  t.view?.value;
  t.picked?.value;
  const here = t.cursor.value ?? Math.floor(rows / 2) * cols + Math.floor(cols / 2);
  const focus = (p: number) => box.current?.querySelector<HTMLElement>(`[data-p="${p}"]`)?.focus();

  useEffect(() => {
    // Arrow keys reach the board from anywhere that has no use for them.
    const key = (e: KeyboardEvent) => {
      if (!e.key.startsWith('Arrow') || e.defaultPrevented) return;
      const at = document.activeElement;
      if (at && at !== document.body && (box.current?.contains(at) || at.closest('.panel, .menu-pop, [role=radiogroup]'))) return;
      e.preventDefault();
      focus(here);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [here]);

  const step = (e: KeyboardEvent) => {
    const k = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as const)[e.key as 'ArrowUp'];
    if (k) {
      e.preventDefault();
      t.key(k);
      focus(t.cursor.value ?? here);
    } else if (e.key === 'Escape' && t.key('cancel')) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  return (
    <div
      ref={box}
      class="sr"
      role="grid"
      aria-label={L('棋盘', 'Board')}
      onKeyDown={step}
      onFocusOut={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node)) {
          t.cursor.value = null;
          t.refresh();
        }
      }}
    >
      {Array.from({ length: rows }, (_, r) => (
        <div role="row" key={r}>
          {Array.from({ length: cols }, (_, c) => {
            const p = r * cols + c;
            return (
              <button
                key={p}
                type="button"
                role="gridcell"
                data-p={p}
                tabIndex={p === here ? 0 : -1}
                aria-selected={t.picked?.value === p}
                onFocus={(e) => {
                  // After a press of the mouse, WebKit does not call it visible that a key has brought the focus here.
                  if (!(byKey() || e.currentTarget.matches(':focus-visible')) || t.cursor.value === p) return;
                  t.cursor.value = p;
                  t.refresh();
                }}
                onClick={() => {
                  t.press(p);
                  t.release(p);
                }}
              >
                {describe(t, p)}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Says the last turn aloud, and what is recommended for the next one. Two at one screen are called by their names. */
export function Announcer({ table: t, seats, tip }: { table: Table; seats?: Told['seats']; tip?: number }) {
  const s = t.last.value;
  let text = '';
  if (tip !== undefined) {
    const point = pointName(toOf(tip), t.rule);
    text = kindOf(tip) === MOVE ? L('支招：{from} 走到 {point}', 'Hint: {from} to {point}', { from: pointName(fromOf(tip), t.rule), point }) : L('支招：{point}', 'Hint: {point}', { point });
  } else if (s) {
    const point = pointName(toOf(s.action), t.rule);
    const who = seats && twoHere(seats) ? called(seats, s.side) : sideOf(s.side);
    // Whoever has shut the other side in may have to give up a stone.
    if (t.viewAt(t.at.value - 1).yielding) text = L('第 {k} 手，{who}让出 {point}', 'Turn {k}, {who}: {point} given up', { k: turnsOf(t.steps.value).length, who, point });
    else if (kindOf(s.action) === TAKE) text = L('{point} 被掐', '{point} taken', { point });
    else if (kindOf(s.action) === MOVE) text = L('{who} {from} 走到 {point}', '{who} {from} to {point}', { who, from: pointName(fromOf(s.action), t.rule), point });
    else text = `${tr(who)} ${point}`;
    const made = madeText(s.effect, t.rule);
    if (made) text += joint('，', '. ') + capital(tr(made));
    const more = s.view.side === s.side && s.view.phase === s.phase && !s.view.yielding;
    if (more && s.view.pending && s.effect.gain) text += joint('，', ', ') + L('掐{n}子', 'takes {n}', { n: num(s.view.pending) });
  }
  return (
    <div class="sr" aria-live="polite">
      {text}
    </div>
  );
}
