import * as THREE from 'three';
import type { Side } from '../engine/engine';
import { signs } from './names';
import type { Clear, Piece, PiecesId } from './types';

/** Repeatable pseudo-random numbers, so a pile looks the same after every reload. */
export function rand(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Spot {
  pos: THREE.Vector3;
  rot: THREE.Quaternion;
}

interface Heap {
  x: number;
  z: number;
  /** half extents */
  w: number;
  d: number;
}

export interface BoardSize {
  cols: number;
  rows: number;
}

/**
 * How far apart the lines are. Up to eight of them are 1 apart. More are drawn on the same ground, only closer together: so
 * they fit on the screen, and between the things that lie around a board.
 */
export const pitchOf = ({ cols, rows }: BoardSize) => Math.min(1, 8 / Math.max(cols, rows));
/** How large the stones for them are. Small ones are easier to tell apart when they fill a little more of the room there is. */
export const sizeOf = (b: BoardSize) => pitchOf(b) ** 0.85;

const UP = new THREE.Vector3(0, 1, 0);

// All of this is reckoned with stones of size 1.

/** The outermost stones of a heap reach this far beyond it. */
const RIM = 0.28;
/** Half the length of the longest stone there is. */
const LONG = 0.38;
/** The height of a heap is known at points this far apart. */
const GRID = 0.06;
/** How far a stone presses into whatever is under it. */
const SINK = 0.012;

/** What a heap has to know of the form of a stone. */
interface Form {
  /** half its length, height and width */
  half: THREE.Vector3;
  /** points all over it, seen from its middle: x, y and z one after the other */
  skin: Float32Array;
}
const forms = new WeakMap<THREE.BufferGeometry, Form>();

function formOf({ geometry, userData }: Piece): Form {
  const known = forms.get(geometry);
  if (known) return known;
  const p = geometry.getAttribute('position').array;
  const half = new THREE.Vector3(0, userData.height / 2, 0);
  for (let i = 0; i < p.length; i += 3) {
    half.x = Math.max(half.x, Math.abs(p[i]));
    half.z = Math.max(half.z, Math.abs(p[i + 2]));
  }
  // One point is enough for every little cube that the surface goes through.
  const fine = 5.5 / Math.sqrt(half.x * half.y + half.y * half.z + half.z * half.x);
  const seen = new Uint8Array(32 ** 3);
  const skin: number[] = [];
  const add = (x: number, y: number, z: number) => {
    const cube = ((Math.round(x * fine) + 16) * 32 + Math.round(y * fine) + 16) * 32 + Math.round(z * fine) + 16;
    if (seen[cube]) return;
    seen[cube] = 1;
    skin.push(x, y, z);
  };
  for (let i = 0; i < p.length; i += 3) add(p[i], p[i + 1] - half.y, p[i + 2]);
  // Flat sides have corners only at their edge.
  const corners = geometry.index!.array;
  for (let i = 0; i < corners.length; i += 3) {
    const a = corners[i] * 3;
    const b = corners[i + 1] * 3;
    const c = corners[i + 2] * 3;
    add((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3 - half.y, (p[a + 2] + p[b + 2] + p[c + 2]) / 3);
  }
  const form = { half, skin: new Float32Array(skin) };
  forms.set(geometry, form);
  return form;
}

/**
 * The underside of the stone that is being laid: points on it, seen from its middle, and over which point of the grid
 * each of them is. The first three are not on it. They stand around it, so far down that they never hold it.
 */
const under = {
  count: 0,
  x: new Float32Array(999),
  y: new Float32Array(999),
  z: new Float32Array(999),
  at: new Int32Array(999),
};
[[2, 0], [-1, 1.7], [-1, -1.7]].forEach(([x, z], n) => {
  under.x[n] = x;
  under.y[n] = 2;
  under.z[n] = z;
});

/** Whether the middle of the stone is between these three points. */
function around(a: number, b: number, c: number) {
  const { x, z } = under;
  const u = x[a] * z[b] - z[a] * x[b];
  const v = x[b] * z[c] - z[b] * x[c];
  const w = x[c] * z[a] - z[c] * x[a];
  return (u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0);
}

/** Stones that lie on top of each other, laid one by one, with their middles inside an ellipse. */
class Pile {
  readonly stones: { seed: number; spot: Spot }[] = [];
  /** how high it is at every point of the grid */
  private top: Float32Array;
  private columns: number;
  private middle: number;
  /** the points that hold the stone that is being laid */
  private feet = [0, 1, 2];
  /** how steeply these rise along x and z */
  private slope = new THREE.Vector2();

  constructor(readonly key: string, private w: number, private d: number) {
    const points = (half: number) => 2 * Math.ceil((half + 0.7) / GRID) + 1;
    this.columns = points(w);
    this.top = new Float32Array(this.columns * points(d)).fill(-SINK);
    this.middle = (this.top.length - 1) / 2;
  }

  /** Turns the stone, whose middle is `dx` and `dz` away from a point of the grid. */
  private turn({ skin, half }: Form, rot: THREE.Quaternion, dx = 0, dz = 0) {
    const [a, b, c, , d, e, f, , g, h, i] = new THREE.Matrix4().makeRotationFromQuaternion(rot).elements;
    const { x, y, z, at } = under;
    let n = 3;
    for (let k = 0; k < skin.length; k += 3) {
      const u = skin[k];
      const v = skin[k + 1];
      const w = skin[k + 2];
      y[n] = b * u + e * v + h * w;
      if (y[n] > half.y / 2) continue;
      x[n] = a * u + d * v + g * w;
      z[n] = c * u + f * v + i * w;
      at[n] = Math.round((dz + z[n]) / GRID) * this.columns + Math.round((dx + x[n]) / GRID);
      n++;
    }
    under.count = n;
    this.feet = [0, 1, 2];
  }

  /**
   * How high the middle of the stone is over a point of the grid when it has rocked until it lies still. Every point
   * under it says how high its middle has to be for the heap not to come through there. It comes to rest on the lowest
   * plane above all of these, which touches three of them, with its middle between them. To find these three, the one
   * that sticks out most takes the place of another until none does. That only ever raises the plane, so it can give up
   * at a limit. With a `step` it looks at some of the points only.
   */
  private rest(at: number, step = 1, limit = Infinity) {
    const { top } = this;
    const { count, x, y: low, z, at: off } = under;
    let [a, b, c] = this.feet;
    for (let turns = 0; ; turns++) {
      const h = top[at + off[a]] - low[a];
      const bx = x[b] - x[a];
      const bz = z[b] - z[a];
      const bh = top[at + off[b]] - low[b] - h;
      const cx = x[c] - x[a];
      const cz = z[c] - z[a];
      const ch = top[at + off[c]] - low[c] - h;
      // Not 0, even if all three are in one line.
      const det = bx * cz - cx * bz || 1e-9;
      const sx = (bh * cz - ch * bz) / det;
      const sz = (ch * bx - bh * cx) / det;
      const y = h - sx * x[a] - sz * z[a];
      let most = 0.003;
      let k = -1;
      for (let n = 3; n < count && y < limit; n += step) {
        const over = top[at + off[n]] - low[n] - y - sx * x[n] - sz * z[n];
        if (over > most) {
          most = over;
          k = n;
        }
      }
      if (k < 0 || turns > 15) {
        this.slope.set(sx, sz);
        this.feet = [a, b, c];
        return y;
      }
      if (around(k, b, c)) a = k;
      else if (around(a, k, c)) b = k;
      else c = k;
    }
  }

  /** The same for a stone that does not rock. */
  private stop(at: number) {
    let y = 0;
    for (let n = 3; n < under.count; n++) y = Math.max(y, this.top[at + under.at[n]] - under.y[n]);
    return y;
  }

  /** Lays one more stone where it comes to lie low, flat and close to the middle of the heap. */
  add(stone: Piece, seed: number, r: () => number) {
    const form = formOf(stone);
    const { x: long, y: flat, z: wide } = form.half;
    // How much higher its middle is when it stands on its end, and when it stands on its side.
    const end = Math.sqrt(long ** 2 - flat ** 2);
    const side = Math.sqrt(Math.max(0, wide ** 2 - flat ** 2));
    const up = new THREE.Vector3();
    for (let tries = 0; ; tries++) {
      // Where it would stand up or slide off it is not left, but put down again. It gets less fussy every time.
      const steep = (0.6 + tries * 0.05) * end;
      const yaw = r() * Math.PI * 2;
      const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
      const rot = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
      this.turn(form, rot);
      let best = Infinity;
      let bi = 0;
      let bj = 0;
      const look = (i: number, j: number) => {
        const far = Math.hypot((i * GRID) / this.w, (j * GRID) / this.d);
        if (far > 1 || far * 0.62 > best) return;
        const y = this.rest(this.middle + j * this.columns + i, 5, (best - far * 0.62) / 2.2 + flat) - flat;
        const { x, y: z } = this.slope;
        const rise = Math.hypot((x * cos - z * sin) * end, (x * sin + z * cos) * side) / Math.hypot(1, x, z);
        const cost = far * 0.62 + y * 2.2 + rise * 0.8;
        if (cost >= best || rise > steep) return;
        best = cost;
        bi = i;
        bj = j;
      };
      for (let k = 0; k < 24; k++) {
        const a = r() * Math.PI * 2;
        const far = Math.sqrt(r());
        look(Math.round((Math.cos(a) * far * this.w) / GRID), Math.round((Math.sin(a) * far * this.d) / GRID));
      }
      // From the best place it slides down as far as it goes.
      for (let was = Infinity; best < was; ) {
        was = best;
        const [i, j] = [bi, bj];
        for (let k = 0; k < 9; k++) if (k !== 4) look(i + (k % 3) - 1, j + Math.floor(k / 3) - 1);
      }
      const at = this.middle + bj * this.columns + bi;
      const pos = new THREE.Vector3(bi * GRID, 0, bj * GRID);
      let held = false;
      for (let k = 1; k < 7; k++) {
        pos.y = this.stop(at);
        // Even where its middle would hardly come lower, it does not stay if it would have to tilt for that.
        held = pos.y - this.rest(at) + this.slope.length() * 0.05 < 0.015 + tries * 0.003;
        if (held) break;
        // It turns about what it stands on, not about its middle, and less every time.
        this.slope.clampLength(0, 0.6 / k);
        up.set(-this.slope.x, 1, -this.slope.y).normalize();
        rot.premultiply(new THREE.Quaternion().setFromUnitVectors(UP, up));
        pos.x += up.x * flat;
        pos.z += up.z * flat;
        this.turn(form, rot, pos.x - bi * GRID, pos.z - bj * GRID);
      }
      up.copy(UP).applyQuaternion(rot.clone().invert());
      if (!held || Math.hypot(up.x * end, up.z * side) > steep) continue;
      pos.add(new THREE.Vector3(0, -flat, 0).applyQuaternion(rot));
      this.cover(stone, { pos, rot });
      this.stones.push({ seed, spot: { pos, rot } });
      return;
    }
  }

  /** Leaves the lowest `n` of these stones where they lie, and nothing on top of them. */
  cut(stones: Piece[], n: number) {
    this.stones.length = n;
    this.top.fill(-SINK);
    this.stones.forEach(({ spot }, i) => this.cover(stones[i], spot));
  }

  /** Raises the heap by a stone that lies there now. */
  private cover({ geometry }: Piece, { pos, rot }: Spot) {
    const m = new THREE.Matrix4().compose(pos, rot, new THREE.Vector3(1, 1, 1)).elements;
    const p = geometry.getAttribute('position').array;
    const v = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) {
      v[i] = (m[0] * p[i] + m[4] * p[i + 1] + m[8] * p[i + 2] + m[12]) / GRID;
      v[i + 1] = m[1] * p[i] + m[5] * p[i + 1] + m[9] * p[i + 2] + m[13] - SINK;
      v[i + 2] = (m[2] * p[i] + m[6] * p[i + 1] + m[10] * p[i + 2] + m[14]) / GRID;
    }
    const corners = geometry.index!.array;
    for (let i = 0; i < corners.length; i += 3) {
      const a = corners[i] * 3;
      const b = corners[i + 1] * 3;
      const c = corners[i + 2] * 3;
      const area = (v[c] - v[a]) * (v[b + 2] - v[a + 2]) - (v[b] - v[a]) * (v[c + 2] - v[a + 2]);
      // Only what looks up can carry another stone.
      if (area < 1e-6) continue;
      for (let z = Math.ceil(Math.min(v[a + 2], v[b + 2], v[c + 2])); z <= Math.max(v[a + 2], v[b + 2], v[c + 2]); z++)
        for (let x = Math.ceil(Math.min(v[a], v[b], v[c])); x <= Math.max(v[a], v[b], v[c]); x++) {
          const s = ((v[c] - x) * (v[b + 2] - z) - (v[b] - x) * (v[c + 2] - z)) / area;
          const t = ((v[a] - x) * (v[c + 2] - z) - (v[c] - x) * (v[a + 2] - z)) / area;
          if (s < 0 || t < 0 || s + t > 1) continue;
          const n = this.middle + z * this.columns + x;
          this.top[n] = Math.max(this.top[n], s * v[a + 1] + t * v[b + 1] + (1 - s - t) * v[c + 1]);
        }
    }
  }
}

/**
 * Where everything lies. The players sit facing each other, each with their own stones
 * at their right hand, so the far player's pile is at the upper left.
 */
export class Layout {
  /** the heaps lie above and below the board, not at its sides */
  portrait = false;
  board: BoardSize = { cols: 7, rows: 7 };
  /** the side sitting nearest to the viewer */
  near: Side = 0;
  /** the names of the lines stand along the left and the near edge */
  named = false;
  /** how far below the upper edge of the board the heaps beside it begin, to keep clear of a plaque in the corner */
  top = 0;
  /** how much longer than the board the two heaps above it, and the two below it, are together */
  spread = 0;

  /** The distance between two lines. */
  get pitch() {
    return pitchOf(this.board);
  }
  /** How large the stones are. */
  get size() {
    return sizeOf(this.board);
  }

  point(p: number, y = 0) {
    const { cols, rows } = this.board;
    const { pitch } = this;
    return new THREE.Vector3(((p % cols) - (cols - 1) / 2) * pitch, y, (Math.floor(p / cols) - (rows - 1) / 2) * pitch);
  }

  /**
   * The point a finger means, or -1. Where lines are close together it covers more than one, and may be `blur` (in gaps
   * between lines) off the mark: then points draw it with a `pull` from 0 to 1 or a little more. The one it `was` at until
   * now counts for a little more as well, for it trembles.
   */
  meant(x: number, z: number, reach: number, blur: number, was: number, pull: (p: number) => number) {
    const at = this.nearest(x, z, reach);
    if (at < 0) return at;
    const { cols, rows } = this.board;
    let [best, least] = [at, Infinity];
    for (const r of [-1, 0, 1]) for (const c of [-1, 0, 1]) {
      const p = at + r * cols + c;
      if (p < 0 || p >= cols * rows || Math.abs((p % cols) - (at % cols)) > 1) continue;
      const to = this.point(p);
      const far = Math.hypot(to.x - x, to.z - z) / this.pitch - blur * pull(p) - (p === was ? 0.14 : 0);
      if (far < least) [best, least] = [p, far];
    }
    return best;
  }

  /** The nearest point to a spot on the ground, or -1. */
  nearest(x: number, z: number, reach = 0.5) {
    const { cols, rows } = this.board;
    const { pitch } = this;
    let c = Math.round(x / pitch + (cols - 1) / 2);
    let r = Math.round(z / pitch + (rows - 1) / 2);
    if (pitch < 1) {
      // Where lines are close together, the outermost ones are hard to hit from inside the board.
      c = THREE.MathUtils.clamp(c, 0, cols - 1);
      r = THREE.MathUtils.clamp(r, 0, rows - 1);
    }
    if (c < 0 || r < 0 || c >= cols || r >= rows) return -1;
    const p = r * cols + c;
    const at = this.point(p);
    return Math.hypot(at.x - x, at.z - z) <= reach ? p : -1;
  }

  /** Stones not yet placed, or stones taken from the enemy, by the player who holds them. */
  heap(holder: Side, taken: boolean): Heap {
    const near = holder === this.near;
    const s = near ? 1 : -1;
    const { cols, rows } = this.board;
    const { pitch, size } = this;
    const { reach, left } = signs(pitch, rows);
    const rim = RIM * size;
    const count = Math.ceil((cols * rows) / 2);
    // Many stones lie higher, and need less ground for each of them.
    const room = count * 0.055 * Math.min(1, Math.cbrt(32 / count)) * size ** 2;
    if (this.portrait) {
      // Side by side, and higher than those beside a board: the less deep they are, the larger it can be.
      const x = (Math.max(cols * pitch, 5) + 0.1 * pitch + this.spread) / 4;
      const w = x - rim;
      const d = Math.max(0.4 * size, (room * 0.6) / w);
      // The names stand between the board and the near ones.
      const z = (rows / 2) * pitch + d + (near && this.named ? reach - 0.03 : 0.4 * pitch);
      return { x: s * (taken ? -x : x), z: s * z, w, d };
    }
    // Two long ones lie along the edge of the board, one behind the other. If they were wider, the board would be smaller.
    // So where they have less room they are higher first, and wider only after that. A few stones need more than their
    // share, not to end up as a tower.
    const end = ((rows + 0.1) / 2) * pitch;
    const d = (2 * end - this.top) / 4 - rim;
    const w = Math.max(0.7 * size, (3.4 / rows) * pitch, room / (end / 2 - rim), (room * 0.8) / d);
    const z = near !== taken ? end - rim - d : this.top - end + rim + d;
    // Names that are larger for their lines, or have two digits, take more room beside the board.
    const gap = 0.5 * pitch + 1.25 * (left - 0.78 * pitch);
    return { x: s * ((cols / 2) * pitch + w + gap), z, w, d };
  }

  private piles = new Map<string, Pile>();
  /**
   * Where the last of these stones comes to lie, on top of the others of its heap. A stone does not move
   * when more are put there or are taken away again, nor when others than before come to lie on it.
   */
  spot(holder: Side, taken: boolean, kind: PiecesId, stones: Piece[]): Spot {
    const h = this.heap(holder, taken);
    const { size } = this;
    const which = `${holder} ${taken}`;
    const key = `${kind} ${size} ${h.w} ${h.d}`;
    let pile = this.piles.get(which);
    if (pile?.key !== key) {
      pile = new Pile(key, h.w / size + RIM - LONG, h.d / size + RIM - LONG);
      this.piles.set(which, pile);
    }
    const known = pile.stones;
    const other = stones.findIndex((s, i) => known[i] && known[i].seed !== s.userData.seed);
    if (other >= 0) pile.cut(stones, other);
    for (let i = pile.stones.length; i < stones.length; i++) pile.add(stones[i], stones[i].userData.seed, rand(i * 31 + holder * 977 + (taken ? 5000 : 0) + 7));
    const { pos, rot } = pile.stones[stones.length - 1].spot;
    return { pos: pos.clone().multiplyScalar(size).add(new THREE.Vector3(h.x, 0, h.z)), rot: rot.clone() };
  }

  /** Points that must be visible while playing. Without `taken`, the heaps of what was taken from the other side are left out. */
  extent(piles = true, named = this.named, taken = true): THREE.Vector3[] {
    const { cols, rows } = this.board;
    const { pitch, size } = this;
    const x = ((cols - 1) / 2 + 0.55) * pitch;
    const z = ((rows - 1) / 2 + 0.55) * pitch;
    const { reach, left } = signs(pitch, rows);
    const [x0, z1] = named ? [-x - (left - 0.55 * pitch), z + (reach - 0.55 * pitch)] : [-x, z];
    const out = [x0, x].flatMap((x) => [-z, z1].map((z) => new THREE.Vector3(x, 0, z)));
    // A heap is round. Because it is not flat, it is seen a little further out than it lies, above all at its far end, and
    // more so in an upright window, where it is higher.
    const high = (this.portrait ? 0.45 : 0.25) * size;
    const rim = RIM * size;
    if (piles)
      for (const s of [0, 1] as Side[])
        for (const t of taken ? [false, true] : [false]) {
          const h = this.heap(s, t);
          for (const k of [-1, 1]) out.push(new THREE.Vector3(h.x + k * (h.w + rim), 0.2 * size, h.z), new THREE.Vector3(h.x, k < 0 ? high : 0, h.z + k * (h.d + rim)));
        }
    return out;
  }

  clear(): Clear {
    const e = this.extent();
    return { x: Math.max(...e.map((p) => Math.abs(p.x))) + 0.3, z: Math.max(...e.map((p) => Math.abs(p.z))) + 0.3 };
  }
}
