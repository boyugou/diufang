import { SIDE, Tile } from '../crown';
import { SNOW } from '../ground/snow';
import type { Place } from '../places';
import { snow as props } from '../props/snow';

/** A bare tree, for winter. */
function boughs(n: number, r: () => number, limbs: [number, number, number][]): HTMLCanvasElement {
  const t = new Tile(n, '#fff');
  const limb = (px: number, pz: number, a: number, w: number, len: number, depth: number) => {
    const steps = 6;
    const pts = [[0, 0]];
    let dir = a;
    for (let i = 0; i < steps; i++) {
      dir += (r() - 0.5) * 0.5;
      pts.push([pts[i][0] + (Math.cos(dir) * len) / steps, pts[i][1] + (Math.sin(dir) * len) / steps]);
    }
    t.at(px, pz, len + 1, (x) => {
      x.lineCap = 'round';
      x.strokeStyle = '#000';
      for (let i = 0; i < steps; i++) {
        x.lineWidth = w * (1 - (0.5 * i) / steps);
        x.beginPath();
        x.moveTo(pts[i][0], pts[i][1]);
        x.lineTo(pts[i + 1][0], pts[i + 1][1]);
        x.stroke();
      }
    });
    if (depth === 0) return;
    for (let i = 0; i < 4; i++) {
      const j = 1 + Math.floor(r() * steps);
      limb(px + pts[j][0], pz + pts[j][1], dir + (i % 2 ? -1 : 1) * (0.4 + 0.6 * r()), w * (0.72 - 0.06 * j), len * (0.45 + 0.25 * r()), depth - 1);
    }
  };
  for (const [w, len, depth] of limbs) limb(r() * SIDE, r() * SIDE, r() * 6.3, w, len, depth);
  return t.canvas;
}

export const snow: Place = {
  ground: SNOW,
  tree: {
    disc: [0.17, 0.07],
    crown: (n, r) => boughs(n, r, [[0.3, 7, 3], [0.26, 6, 3], [0.22, 6, 3]]),
    branch: (n, r) => boughs(n, r, [[0.26, 11, 3]]),
    seed: 21,
  },
  props,
};
