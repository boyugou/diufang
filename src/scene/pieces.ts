import * as THREE from 'three';
import type { Side } from '../engine/engine';
import { black, white } from './pieces/yunzi';
import { dates, ginkgos } from './pieces/date';
import { pits, shards } from './pieces/pit';
import { pebbles, twigs } from './pieces/stone';
import { surface, type Kind } from './pieces/surface';
import type { Piece, PieceId, PieceSet, Quality } from './types';

const SETS: Record<PieceId, [(q: Quality) => Kind, (q: Quality) => Kind]> = {
  stone: [pebbles, twigs],
  pit: [pits, shards],
  date: [dates, ginkgos],
  yunzi: [black, white],
};

/**
 * Dust in the air has light all through it. What comes to lie is duller: loess a little, the
 * pale powder of brick and slate much more. Only snow, the one dust that is blue, stays bright.
 */
function settle({ r, g, b }: THREE.Color, out: THREE.Color) {
  const k = b > r ? 0.87 : 0.64 - (0.32 * Math.min(r, g, b)) / Math.max(r, g, b);
  out.setRGB(Math.sqrt(r) * k, Math.sqrt(g) * k, Math.sqrt(b) * k, THREE.LinearSRGBColorSpace);
}

export function createPieces(id: PieceId, q: Quality): PieceSet {
  const kinds = SETS[id].map((make) => make(q));
  // Shapes are built when first needed: a portrait for the menu takes one of each side.
  const shapes: THREE.BufferGeometry[][] = [[], []];
  const materials = new Set<THREE.Material>();
  return {
    id,
    make(side: Side, seed: number) {
      const kind = kinds[side];
      const i = ((seed % kind.shapes) + kind.shapes) % kind.shapes;
      const shape = (shapes[side][i] ??= kind.shape(i));
      const dust = { uDust: { value: 0 }, uEarth: { value: new THREE.Color() } };
      const material = surface(kind, shape, { ...kind.dress(seed, shape), ...dust }, q);
      materials.add(material);
      const m = new THREE.Mesh(shape, material) as unknown as Piece;
      m.castShadow = m.receiveShadow = true;
      m.userData = {
        side,
        seed,
        radius: shape.userData.radius,
        height: shape.userData.height,
        dust(k, colour) {
          dust.uDust.value = k;
          settle(colour, dust.uEarth.value);
        },
      };
      return m;
    },
    drop({ material }) {
      for (const m of [material].flat()) if (materials.delete(m)) m.dispose();
    },
    dispose() {
      for (const g of shapes.flat()) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
