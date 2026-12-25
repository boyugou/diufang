import * as THREE from 'three';
import type { Side } from '../engine/engine';
import { backs, faces } from './pieces/cap';
import { coins, porcelain } from './pieces/coin';
import { beans, kernels } from './pieces/corn';
import { Ranks } from './pieces/crowd';
import { dates, ginkgos } from './pieces/date';
import { blocks, discs } from './pieces/jade';
import { pits, shards } from './pieces/pit';
import { droppings, reeds } from './pieces/reed';
import { pebbles, twigs } from './pieces/stone';
import { surface, type Kind } from './pieces/surface';
import { black, white } from './pieces/yunzi';
import type { Crowd, Piece, PieceSet, PiecesId, Quality } from './types';

const SETS: Record<PiecesId, [(q: Quality) => Kind, (q: Quality) => Kind]> = {
  stone: [pebbles, twigs],
  pit: [pits, shards],
  reed: [droppings, reeds],
  corn: [kernels, beans],
  date: [dates, ginkgos],
  cap: [faces, backs],
  coin: [coins, porcelain],
  yunzi: [black, white],
  jade: [discs, blocks],
  shard: [pebbles, shards],
};

/**
 * Dust in the air has light all through it. What comes to lie is duller: loess a little, the
 * pale powder of brick and slate much more. Only snow, the one dust that is blue, stays bright.
 */
function settle({ r, g, b }: THREE.Color, out: THREE.Color) {
  const k = b > r ? 0.87 : 0.64 - (0.32 * Math.min(r, g, b)) / Math.max(r, g, b);
  out.setRGB(Math.sqrt(r) * k, Math.sqrt(g) * k, Math.sqrt(b) * k, THREE.LinearSRGBColorSpace);
}

export function createPieces(id: PiecesId, q: Quality): PieceSet {
  const kinds = SETS[id].map((make) => make(q));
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
      return (crowd ??= gather(kinds, q, q === 'high' ? shapesOf(SETS[id].map((make) => make('mid'))) : shapeOf));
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
