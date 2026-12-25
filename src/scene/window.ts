import * as THREE from 'three';
import { MOODS } from './env/moods';
import { paperCut, type Motif } from './papercuts';

// The window beside the kang: a lattice of square panes pasted with white paper, with red paper cuts on
// some of them. It stands in the wall behind the table, and what comes through it falls on everything.

/** The table was not pushed up straight against the wall: that is this much turned. */
export const TURN = 0.105;
/** The mat lies this far below the table top, and the wall this far behind the middle of the board. */
export const MAT = -3.5;
export const WALL = -17.5;

/** Side of a pane with its bar, the thickness of a bar, and of the frame round all of them. */
export const PANE = 2.25;
export const BAR = 0.25;
export const FRAME = 0.45;
export const ROWS = 9;
/** Lower edge of the lowest panes. */
export const SILL = -1.25;
/** Two windows with a post between them: where each begins, and how many panes it is wide. */
export const LIGHTS = [
  { x: -17.1, panes: 6 },
  { x: -1.9, panes: 4 },
];
export const COLUMNS = LIGHTS[0].panes + LIGHTS[1].panes;
/** What is pasted on which pane, counted from the left through both windows, and from below. */
export const CUTS: [Motif, number, number][] = [
  // these are to be seen on the window
  ['fish', 5, 0],
  ['round', 3, 0],
  ['peony', 7, 0],
  ['rooster', 9, 0],
  ['rooster', 4, 1],
  ['round', 6, 1],
  ['fish', 8, 1],
];
/** And these are higher up than anybody sees, but their light falls on the table, beside the board. */
const ABOVE: [Motif, column: number, row: number][] = [
  ['plum', 0, 6],
  ['peony', 2, 4],
  ['plum', 5, 4],
  ['peony', 6, 5],
  ['peony', 3, 7],
];

/** The colour that red paper gives to the light it lets through, for shaders. How much that is, `branch` says in the mood. */
export const RED = 'vec3(1.45, .91, .84)';

/** The lower left corner of a pane. */
export function pane(column: number, row: number): [number, number] {
  const [a, b] = LIGHTS;
  return [column < a.panes ? a.x + column * PANE : b.x + (column - a.panes) * PANE, SILL + row * PANE];
}

/** A canvas on which things are drawn where they are in the window, and come out where their light passes the plane that faces the sun. */
function cast(n: number, fill: string, draw: (x: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const { sun, crown } = MOODS.kang;
  const d = new THREE.Vector3(...sun).normalize();
  const u = new THREE.Vector3(0, 1, 0).cross(d).normalize();
  const v = d.clone().cross(u);
  // from the room, whose x runs along the wall and whose z comes out of it, to the world
  const room = new THREE.Matrix4().makeRotationY(TURN);
  const at = (x: number, y: number) => {
    const p = new THREE.Vector3(x, y, WALL).applyMatrix4(room);
    return [p.dot(u) * crown[0] * n, n - p.dot(v) * crown[0] * n];
  };
  const [o, ex, ey] = [at(0, 0), at(1, 0), at(0, 1)];
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d')!;
  x.fillStyle = fill;
  x.fillRect(0, 0, n, n);
  const wrap = (k: number) => ((k % n) + n) % n;
  for (const i of [-2, -1, 0, 1]) for (const j of [-2, -1, 0, 1]) {
    x.setTransform(ex[0] - o[0], ex[1] - o[1], ey[0] - o[0], ey[1] - o[1], wrap(o[0]) + i * n, wrap(o[1]) + j * n);
    draw(x);
  }
  return c;
}

/** The sun through the paper. */
export const panes = (n: number, r: () => number) => {
  const tone = Array.from({ length: COLUMNS * ROWS }, () => 0.93 + 0.07 * r());
  return cast(n, '#000', (x) => {
    for (let i = 0; i < COLUMNS; i++) for (let k = 0; k < ROWS; k++) {
      const [px, py] = pane(i, k);
      const v = Math.round(255 * tone[k * COLUMNS + i]);
      x.fillStyle = `rgb(${v},${v},${v})`;
      x.fillRect(px + BAR / 2, py + BAR / 2, PANE - BAR, PANE - BAR);
    }
  });
};

/** The sun through what is pasted on the paper: dark where it is. */
export const cuts = (n: number) =>
  cast(n, '#fff', (x) => {
    const side = (PANE - BAR) * 0.96;
    for (const [motif, i, k] of ABOVE) {
      const [px, py] = pane(i, k);
      x.drawImage(paperCut(motif, 256, '#000', true), px + (PANE - side) / 2, py + (PANE - side) / 2, side, side);
    }
  });
