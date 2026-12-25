import * as THREE from 'three';
import type { Side } from '../engine/engine';
import { Ranks } from './pieces/crowd';
import { pebbles, twigs } from './pieces/stone';
import { surface, type Kind } from './pieces/surface';
import { Stock } from './stock';
import type { Crowd, Piece, PieceSet, PiecesId, Quality } from './types';

type Make = (q: Quality) => Kind;
/** What the two sides play with. Those of the first game are there from the start, and the others are fetched when somebody takes them. */
export const sets = new Stock<PiecesId, [Make, Make]>(
  { stone: [pebbles, twigs] },
  {
    pit: () => import('./pieces/pit').then((m) => [m.pits, m.shards]),
    reed: () => import('./pieces/reed').then((m) => [m.droppings, m.reeds]),
    corn: () => import('./pieces/corn').then((m) => [m.kernels, m.beans]),
    date: () => import('./pieces/date').then((m) => [m.dates, m.ginkgos]),
    cap: () => import('./pieces/cap').then((m) => [m.faces, m.backs]),
    coin: () => import('./pieces/coin').then((m) => [m.coins, m.porcelain]),
    yunzi: () => import('./pieces/yunzi').then((m) => [m.black, m.white]),
    jade: () => import('./pieces/jade').then((m) => [m.discs, m.blocks]),
    shard: () => import('./pieces/pit').then((m) => [pebbles, m.shards]),
  },
);

/**
 * Dust in the air has light all through it. What comes to lie is duller: loess a little, the
 * pale powder of brick and slate much more. Only snow, the one dust that is blue, stays bright.
 */
function settle({ r, g, b }: THREE.Color, out: THREE.Color) {
  const k = b > r ? 0.87 : 0.64 - (0.32 * Math.min(r, g, b)) / Math.max(r, g, b);
  out.setRGB(Math.sqrt(r) * k, Math.sqrt(g) * k, Math.sqrt(b) * k, THREE.LinearSRGBColorSpace);
}

/** Such a set, which has to be there already. */
export function createPieces(id: PiecesId, q: Quality): PieceSet {
  const makers = sets.get(id);
  const kinds = makers.map((make) => make(q));
  const shapeOf = shapesOf(kinds);
  const materials = new Set<THREE.Material>();
  let crowd: (Crowd & { dispose(): void }) | null = null;
  return {
    id,
    make(side, seed) {
      const shape = shapeOf(side, seed);
      const dust = { uDust: { value: 0 }, uEarth: { value: new THREE.Color() } };
      const material = surface(kinds[side], shape, { ...kinds[side].dress(seed, shape), ...dust }, q);
      materials.add(material);
      const m = new THREE.Mesh(shape, material);
      m.castShadow = m.receiveShadow = true;
      return piece(m, side, seed, (k, colour) => {
        dust.uDust.value = k;
        settle(colour, dust.uEarth.value);
      });
    },
    drop({ material }) {
      for (const m of [material].flat()) if (materials.delete(m)) m.dispose();
    },
    get crowd() {
      // Where there are so many, each is small, and needs no finer shape than at middle quality.
      return (crowd ??= gather(kinds, q, q === 'high' ? shapesOf(makers.map((make) => make('mid'))) : shapeOf));
    },
    dispose() {
      shapeOf.dispose();
      for (const m of materials) m.dispose();
      crowd?.dispose();
    },
  };
}

/** Which shape a piece has. They are built when first needed: a portrait for the menu takes one of each side. */
function shapesOf(kinds: Kind[]) {
  const shapes: THREE.BufferGeometry[][] = [[], []];
  const of = (side: Side, seed: number) => {
    const kind = kinds[side];
    const i = ((seed % kind.shapes) + kind.shapes) % kind.shapes;
    return (shapes[side][i] ??= kind.shape(i));
  };
  return Object.assign(of, { dispose: () => shapes.flat().forEach((g) => g.dispose()) });
}

const piece = (mesh: THREE.Mesh, side: Side, seed: number, dust: Piece['userData']['dust']) => {
  const { radius, height } = mesh.geometry.userData;
  return Object.assign(mesh, { userData: { side, seed, radius, height, dust } }) as Piece;
};

function gather(kinds: Kind[], q: Quality, shapeOf: ReturnType<typeof shapesOf>): Crowd & { dispose(): void } {
  const sides = kinds.map((kind) => new Ranks(kind, q));
  const group = new THREE.Group().add(...sides);
  const earth = new THREE.Color();
  return {
    group,
    make(side, seed) {
      const { piece: mesh, dust } = sides[side].enlist(seed, shapeOf(side, seed));
      return piece(mesh, side, seed, (k, colour) => {
        settle(colour, earth);
        dust(k, earth);
      });
    },
    drop: (one) => sides.forEach((s) => s.dismiss(one)),
    dispose() {
      shapeOf.dispose();
      for (const s of sides) s.dispose();
    },
  };
}
