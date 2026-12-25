import { signal } from '@preact/signals';
import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { Dust } from '../src/scene/dust';
import type { Environment } from '../src/scene/env';
import { Layout } from '../src/scene/layout';
import { STEPS } from '../src/scene/pace';
import { createPieces, sets } from '../src/scene/pieces';
import { places } from '../src/scene/places';
import { Stage } from '../src/scene/stage';
import { Stock } from '../src/scene/stock';
import { Stones } from '../src/scene/stones';
import { Timeline } from '../src/scene/timeline';
import type { PieceSet, PiecesId, SceneId } from '../src/scene/types';
import { breathe } from './setup';

afterEach(() => vi.restoreAllMocks());

/** A stage that nobody sees: it changes its place and its pieces in the same order as the real one, but draws nothing. */
function unseen(scene: SceneId, pieces: PiecesId) {
  const nothing = () => {};
  const soon = async () => {};
  const step = STEPS.findIndex((s) => s.tier === 'low');
  const stones = { set: createPieces(pieces, 'low'), many: false, soil: nothing, tidy: nothing, dress: (set: PieceSet) => void (stones.set = set) };
  const style = { opacity: '1', transition: '' };
  const env = { id: scene, setScene: (id: SceneId) => void (env.id = id), setBoard: soon, setQuality: nothing, admit: soon, prepare: soon, ready: soon };
  const own = { o: { scene, pieces }, step, stones, env, time: new Timeline(), canvas: { style }, slow: new Set(), turn: Promise.resolve(), busy: 0, board: null, titled: null, coming: signal(null), away: false, changes: 0 };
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

it('stays where it is, with the pieces that lie there, when others could not be fetched', async () => {
  const { stage, style, lying } = unseen('loess', 'stone');
  vi.spyOn(places, 'bring').mockResolvedValueOnce(false);
  let shown = 0;
  expect(await stage.setScene('brick', 'stone', () => shown++)).toBe(false);
  expect([stage.place, style.opacity, shown]).toEqual(['loess', '1', 1]);
  vi.spyOn(sets, 'bring').mockResolvedValueOnce(false);
  expect(await stage.setPieces('date')).toBe(false);
  expect(lying()).toBe('stone');
  // Two were chosen one right after the other, and only the first one came.
  const first = stage.setPieces('yunzi');
  vi.spyOn(sets, 'bring').mockResolvedValueOnce(false);
  expect([await stage.setPieces('cap'), await first]).toEqual([false, true]);
  expect([stage.pieces, lying()]).toEqual(['stone', 'stone']);
  // The next time the connection is there again.
  expect(await stage.setScene('brick', 'date')).toBe(true);
  expect([stage.place, lying()]).toEqual(['brick', 'date']);
});

it('fetches a thing once, however many ask for it, and again only if it did not come', async () => {
  let asked = 0;
  const stock = new Stock<'here' | 'away', number>({ here: 1 }, { away: async () => (++asked < 2 ? Promise.reject(new Error()) : 2) });
  expect([await stock.bring('here'), stock.get('here'), asked]).toEqual([true, 1, 0]);
  expect(await Promise.all([stock.bring('away'), stock.bring('away')])).toEqual([false, false]);
  expect([asked, stock.has('away')]).toEqual([1, false]);
  expect(await Promise.all([stock.bring('away'), stock.bring('away'), stock.bring('away')])).toEqual([true, true, true]);
  expect([asked, stock.get('away')]).toEqual([2, 2]);
  await stock.bring('away');
  expect(asked).toBe(2);
});

it('lets the stones that a smaller board does not need go in peace, also where so many were drawn together', async () => {
  const soon = async () => {};
  const time = new Timeline();
  const layout = Object.assign(new Layout(), { board: { cols: 15, rows: 15 } });
  const env = { look: { dust: new THREE.Color() }, admit: soon } as unknown as Environment;
  const stones = new Stones(new THREE.Scene(), time, layout, { puff: () => {}, trail: () => {} } as unknown as Dust, env, createPieces('stone', 'low'));
  stones.dress(stones.set, true);
  stones.arrange({ cells: Array<number>(225).fill(0), hand: [113, 112], lost: [0, 0] });
  const stage = Object.assign(Object.create(Stage.prototype), { layout, time, stones, env, loupe: { parts: [] }, begun: true, turn: Promise.resolve() });
  const small = layout.size;
  layout.board = { cols: 5, rows: 5 };
  stage.gather();
  stones.arrange({ cells: Array<number>(25).fill(0), hand: [13, 12], lost: [0, 0] }, 0.6);
  const going = () => (stones as unknown as { leaving: { mesh: THREE.Mesh }[] }).leaving.map((b) => b.mesh.scale.x);
  expect(going()).toHaveLength(200);
  let last = going();
  for (let i = 0; i < 60; i++) {
    time.update(1 / 60);
    await breathe();
    if (going().length) last = going();
  }
  // They were hardly to be seen any more when they were taken away.
  expect(Math.max(...last)).toBeLessThan(0.3 * small);
  expect([going().length, stones.many]).toEqual([0, false]);
});
