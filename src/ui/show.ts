import { signal } from '@preact/signals';
import type { RuleSpec } from '../engine/rules';
import { scenesFor, type Chapter } from '../game/demo';
import { desk, lay, stage, still, table } from '../game/world';
import { on } from './route';

/** What the board shows right now: a chapter of the rules, and which of its scenes. */
export const showing = signal<{ chapter: Chapter; i: number } | null>(null);

/** seconds to draw another board, and to put the stones for a scene in place */
const DRAW = 0.9;
const GLIDE = 0.55;

let turn = 0;
const pause = (seconds: number) => new Promise((r) => setTimeout(r, seconds * 1000));

/** Nothing new happens on the board after this. */
export function hush() {
  turn++;
  showing.value = null;
}

/** Acts out a chapter with real stones, one scene after the other, or only the scene `one`. */
export async function show(rule: RuleSpec, chapter: Chapter, one?: number) {
  const mine = ++turn;
  // Another page may have taken the board and the engine, now or while this one was waiting.
  const ours = () => mine === turn && on('rules');
  if (!ours()) return;
  const { cols, rows } = stage.layout.board;
  lay(rule, DRAW);
  if (cols !== rule.cols || rows !== rule.rows) {
    table.open(rule, { seconds: GLIDE });
    await pause(DRAW);
    if (!ours()) return;
  }
  for (const [i, scene] of scenesFor(desk, rule, chapter).entries()) {
    if (!ours()) return;
    if (!scene || (one !== undefined && i !== one)) continue;
    showing.value = { chapter, i };
    table.open(scene.rule, { start: scene.start, seconds: still() ? 0 : GLIDE });
    await pause(GLIDE + 0.45);
    for (const beat of scene.beats) {
      if (!ours()) return;
      if (beat.act !== undefined) {
        const done = table.act(beat.act);
        if (still()) stage.time.finish();
        await done;
        if (!ours()) return;
      }
      if (beat.hop && !still()) stage.hop(beat.hop);
      if (beat.marks) {
        table.extra.value = beat.marks;
        table.refresh();
      }
      await pause(beat.hold);
    }
    await pause(1.3);
  }
}
