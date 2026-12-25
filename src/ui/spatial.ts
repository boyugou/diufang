import { effect } from '@preact/signals';
import { fromOf, kindOf, MOVE, Phase, toOf } from '../engine/engine';
import type { Match } from '../game/match';
import { lang } from '../i18n';
import { promptFor, ruleName } from './words';

declare global {
  interface Window {
    spatialBoard?: (snapshot: ReturnType<typeof position> | null) => void;
    spatialInput?: (revision: number, point: number) => void;
  }
}

// These commands never overlap a crossing. The ordinary table remains the only input path.
const undo = -1;
const hint = -2;
let revision = 0;

function position(m: Match, revision: number) {
  const t = m.table;
  const v = t.view.value;
  const { cols, rows, palace } = t.rule;
  const picked = t.picked.value;
  const { big, small } = promptFor(m);
  const tip = m.advice?.action;
  const turn = t.hands.value;
  const ready = !t.moving.value && !m.paused.value && (turn === 'both' || turn === v.side);
  const available = new Set<number>();
  if (ready) {
    for (const a of t.options) {
      if (kindOf(a) !== MOVE) available.add(toOf(a));
      else if (picked === null) available.add(fromOf(a));
      else if (fromOf(a) === picked) available.add(toOf(a));
    }
  }
  return {
    revision, cols, rows, palace, picked, aimed: t.aimed.value, side: v.side,
    english: lang.value !== 'zh', name: ruleName(m.setup.ruleId), big, small,
    cells: Array.from(t.board.cells), ready, available: [...available], taking: v.pending > 0,
    last: t.last.value ? toOf(t.last.value.action) : null,
    tip: tip === undefined ? [] : kindOf(tip) === MOVE ? [fromOf(tip), toOf(tip)] : [toOf(tip)],
    undo: m.canUndo && !t.moving.value, hint: m.canAsk && ready, thinking: m.wondering.value,
  };
}

/** A move can arrive after undo, an opponent's answer, or a change of page. Never play it on a different board. */
export function spatialMatch(m: Match) {
  const post = window.spatialBoard;
  if (!post || m.far || m.setup.clock || m.watching) return;
  let active = true;
  const dispose = effect(() => {
    const generation = ++revision;
    const snapshot = m.result.value || m.table.view.value.phase === Phase.Over ? null : position(m, generation);
    window.spatialInput = undefined;
    // A move changes several signals in succession. Only send a settled position.
    queueMicrotask(() => {
      if (!active || generation !== revision) return;
      post(snapshot);
      if (!snapshot) return;
      window.spatialInput = (seen, p) => {
        if (!active || seen !== revision || seen !== snapshot.revision || !Number.isInteger(p) || m.table.frozen || m.paused.value) return;
        if (p === undo && snapshot.undo) m.undo();
        else if (p === hint && snapshot.hint) void m.hint();
        else if (snapshot.ready && p >= 0 && p < snapshot.cells.length) {
          m.table.press(p, true);
          m.table.release(p, Math.max(snapshot.cols, snapshot.rows) <= 9);
        }
      };
    });
  });
  return () => {
    active = false;
    dispose();
    window.spatialInput = undefined;
    post(null);
  };
}
