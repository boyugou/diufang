import { expect, it } from 'vitest';
import { STEPS } from '../src/scene/pace';
import { createPieces } from '../src/scene/pieces';
import { Stage } from '../src/scene/stage';
import { Timeline } from '../src/scene/timeline';
import type { PieceSet, PiecesId, SceneId } from '../src/scene/types';

/** A stage that nobody sees: it changes its place and its pieces in the same order as the real one, but draws nothing. */
function unseen(scene: SceneId, pieces: PiecesId) {
  const nothing = () => {};
  const soon = async () => {};
  const step = STEPS.findIndex((s) => s.tier === 'low');
  const stones = { set: createPieces(pieces, 'low'), many: false, soil: nothing, tidy: nothing, dress: (set: PieceSet) => void (stones.set = set) };
  const style = { opacity: '1', transition: '' };
  const env = { setScene: nothing, setBoard: soon, setQuality: nothing, admit: soon, prepare: soon, ready: soon };
  const own = { o: { scene, pieces }, step, stones, env, time: new Timeline(), canvas: { style }, slow: new Set(), turn: Promise.resolve(), busy: 0, board: null, titled: null };
  const stage = Object.assign(Object.create(Stage.prototype), own, { relight: nothing, settleIn: soon, resize: nothing, draw: nothing });
  /** Has the picture get finer, as it does by itself on a machine that can carry it. */
  const refine = (): Promise<void> => stage.go(STEPS.findIndex((s) => s.tier === 'mid'));
  return { stage: stage as Stage, refine, style, lying: () => stones.set.id };
}

it('lays down the pieces that were chosen last, also when the place was still changing', async () => {
  const { stage, lying } = unseen('loess', 'stone');
  const place = stage.setScene('slate');
  await stage.setPieces('yunzi');
  await place;
  expect(lying()).toBe('yunzi');
  // The page about the history brings pieces of its own, and is left before they are there.
  const record = stage.setScene('loess', 'shard');
  await stage.setPieces('stone');
  await record;
  expect(lying()).toBe('stone');
});

it('leaves a change of pieces to those who arrange the heaps for them, when the picture gets finer meanwhile', async () => {
  const { stage, refine, lying } = unseen('loess', 'stone');
  // Their turn does not come before the picture is finer.
  let turn = () => {};
  Object.assign(stage, { turn: new Promise<void>((done) => (turn = done)) });
  const pieces = stage.setPieces('date');
  await refine();
  expect(lying()).toBe('stone');
  turn();
  await pieces;
  expect(lying()).toBe('date');
});

it('shows another place only when everything lies still there', async () => {
  const { stage, style } = unseen('loess', 'stone');
  let there = false;
  await stage.setScene('brick', 'stone', () => stage.time.add(0, 0.6, () => {}, { end: () => (there = style.opacity === '0') }));
  expect([there, stage.time.busy, style.opacity]).toEqual([true, false, '1']);
});
